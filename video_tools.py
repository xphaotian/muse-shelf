"""Local video covers and MP4 clips for registered VisualLibrary files."""
from dataclasses import dataclass
from functools import lru_cache
import hashlib
import json
import math
import os
from pathlib import Path
import random
import re
import subprocess
import sys
from tempfile import NamedTemporaryFile, TemporaryDirectory
from threading import BoundedSemaphore, Condition, Lock
from time import monotonic

from atelier import _linked
from visual_library import VIDEOS, folder_name, verify_header


_MEDIA_URL = re.compile(r'/visual-file/([0-9a-f]{64}\.[a-z0-9]{3,5})')
_COVER_KEY = re.compile(r'[0-9a-f]{64}\.jpg')
_PTS = re.compile(rb'\bpts_time:([-+0-9.eE]+)')
_COVER_EXTS = {'.jpg', '.jpeg', '.png', '.webp'}
_GENERIC_STEMS = {'cover', 'poster'}
_MAX_PIXELS = 7680 * 4320
_MAX_JPEG = 512 * 1024
_WORKERS = BoundedSemaphore(2)
_TRANSCODE = Lock()
_PLAY_KEY = re.compile(r'[0-9a-f]{64}\.mp4')
_PROCESS_ERRORS = (OSError, subprocess.SubprocessError)


def _local_drive(drive):
    if not re.fullmatch(r'[A-Za-z]:', drive):
        return False
    from ctypes import windll
    return windll.kernel32.GetDriveTypeW(drive + '\\') in (2, 3, 5, 6)


def _local(path):
    return path.is_absolute() and (sys.platform != 'win32' or _local_drive(path.drive))


def _tool(name):
    executable = name + ('.exe' if sys.platform == 'win32' else '')
    runtime = Path(__file__).resolve().parent / 'runtime'
    folders = [runtime, runtime / 'ffmpeg' / 'bin', runtime / 'bin']
    folders.extend(Path(folder.strip('"')) for folder in os.get_exec_path() if folder)
    for folder in folders:
        candidate = folder / executable
        try:
            if _local(candidate) and candidate.is_file():
                resolved = candidate.resolve()
                if _local(resolved) and os.access(resolved, os.X_OK):
                    return str(resolved)
        except (OSError, RuntimeError):
            continue
    return None


def _run(command, timeout, *, diagnostics=False):
    # Child processes have no console, interactive input, or shell expansion.
    return subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE if diagnostics else subprocess.DEVNULL,
                          creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
                          timeout=timeout, check=True)


def _input(path):
    # A fixed demuxer prevents playlist interpretation even for renamed inputs.
    options = ['-protocol_whitelist', 'file', '-max_streams', '32',
               '-probesize', '8388608', '-analyzeduration', '5000000']
    if path.suffix.lower() == '.webm':
        options += ['-f', 'matroska']
    else:
        options += ['-f', 'mov', '-enable_drefs', '0', '-use_absolute_path', '0']
    return [*options, '-i', str(path)]


def _ffmpeg(binary, loglevel='error'):
    return [binary, '-hide_banner', '-nostdin', '-nostats', '-v', loglevel, '-xerror',
            '-max_alloc', '134217728', '-filter_threads', '1', '-threads', '2',
            '-max_pixels', str(_MAX_PIXELS)]


def _finite(value):
    try:
        number = float(value)
        return number if math.isfinite(number) else None
    except (TypeError, ValueError, OverflowError):
        return None


def _seconds(value, label):
    number = _finite(value) if type(value) in (float, int) else None
    if number is None or number < 0:
        raise ValueError(label + '须为非负秒数')
    return number


def _stamp(path):
    stat = path.stat()
    return stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns


@dataclass(frozen=True)
class _Media:
    duration: float = 0
    width: int = 0
    height: int = 0
    video: int | None = None
    embedded: int | None = None
    audio: int = 0
    frame_interval: float = 1 / 24

    def at_end(self, seconds, error):
        # A browser's presentation timeline and container metadata can differ by
        # a frame, especially after audio resampling or compatibility playback.
        if not self.duration or seconds <= self.duration:
            return seconds
        if seconds - self.duration > min(.1, max(.001, self.frame_interval)) + 1e-6:
            raise ValueError(error)
        return self.duration


@lru_cache(maxsize=128)
def _probe(binary, path, stamp, retry_window):
    # The stamp invalidates changed media. The short window also expires failed probes.
    fields = ('format=duration:stream=index,codec_type,width,height,duration,avg_frame_rate'
              ':stream_disposition=attached_pic:stream_side_data=rotation')
    try:
        result = _run([binary, '-v', 'quiet', '-max_alloc', '134217728',
                       '-show_entries', fields, '-of', 'json', *_input(path)], 6)
        info = json.loads(result.stdout)
    except (*_PROCESS_ERRORS, ValueError):
        return _Media()
    streams = info.get('streams', [])
    video = embedded = None
    for stream in streams:
        if stream.get('codec_type') != 'video':
            continue
        width, height = stream.get('width', 0), stream.get('height', 0)
        if stream.get('disposition', {}).get('attached_pic'):
            if embedded is None and 0 < width * height <= _MAX_PIXELS:
                embedded = stream['index']
        elif video is None and width > 0 and height > 0:
            video = stream
    if video is None:
        return _Media()
    duration = _finite(info.get('format', {}).get('duration')) or _finite(video.get('duration')) or 0
    width, height = video['width'], video['height']
    rotation = next((s['rotation'] for s in video.get('side_data_list', []) if 'rotation' in s), 0)
    if abs(rotation) % 180 == 90:
        width, height = height, width
    frames, _, period = video.get('avg_frame_rate', '0/0').partition('/')
    frames, period = _finite(frames), _finite(period)
    interval = period / frames if frames and period else 1 / 24
    return _Media(max(0, duration), width, height, video['index'], embedded,
                  sum(s.get('codec_type') == 'audio' for s in streams), interval)


@lru_cache(maxsize=8)
def _mp4_encoders(binary):
    try:
        output = _run([binary, '-hide_banner', '-encoders'], 5).stdout
    except _PROCESS_ERRORS:
        return False, False
    return bool(re.search(rb'\s+libx264\s', output)), bool(re.search(rb'\s+aac\s', output))


@lru_cache(maxsize=32)
def _read_frame(binary, path, index, seek, stamp, retry_window):
    command = _ffmpeg(binary, 'info')
    if seek is not None:
        command += ['-copyts', '-start_at_zero', '-ss', f'{seek:.6f}']
    filters = "scale=w='min(480,iw)':h='min(480,ih)':force_original_aspect_ratio=decrease"
    filters += ',format=yuvj420p,blackframe=amount=98:threshold=24,showinfo'
    try:
        result = _run([*command, *_input(path), '-map', f'0:{index}', '-an', '-sn', '-dn',
                       '-vf', filters, '-frames:v', '1', '-c:v', 'mjpeg', '-threads:v', '1',
                       '-q:v', '4', '-f', 'image2pipe', 'pipe:1'], 5, diagnostics=True)
    except _PROCESS_ERRORS:
        return None
    if not (16 <= len(result.stdout) <= _MAX_JPEG and verify_header(result.stdout, '.jpg')
            and result.stdout.endswith(b'\xff\xd9')):
        return None
    match = _PTS.search(result.stderr)
    timestamp = _finite(match[1]) if match else None
    if seek is not None and timestamp is None:
        return None
    black = bool(re.search(rb'\bframe:0\s+pblack:', result.stderr))
    return result.stdout, max(0, timestamp) if seek is not None else None, black


def _atomic_write(path, data):
    stream = NamedTemporaryFile(prefix='.cover-', dir=path.parent, delete=False)
    temp = Path(stream.name)
    try:
        with stream:
            stream.write(data)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


class VideoTools:
    def __init__(self, visual):
        self._visual = visual
        self._personal = visual.personal
        self._cache = self._personal / '素材馆' / '视频封面缓存'
        self._exports = self._personal / '素材馆' / '片段导出'
        self._playback = self._personal / '素材馆' / '播放缓存'
        self._jobs = Condition()
        self._active = 0

    def finish_exports(self):
        with self._jobs:
            self._jobs.wait_for(lambda: self._active == 0, timeout=320)

    def _directory(self, path, create=False):
        try:
            if not _local(path):
                raise ValueError('视频工具需要本地素材馆目录')
            for folder in (self._personal, path.parent, path):
                if _linked(folder) or folder.resolve() != folder:
                    raise ValueError('素材馆目录不可用')
                if create:
                    folder.mkdir(parents=folder == self._personal, exist_ok=True)
        except (OSError, RuntimeError):
            raise ValueError('素材馆目录不可用') from None
        return path

    def file(self, key):
        """Resolve a generated cover key for GET /video-cover/<key>."""
        if not isinstance(key, str) or not _COVER_KEY.fullmatch(key):
            return None
        try:
            path = self._directory(self._cache) / key
            if _linked(path) or not path.is_file() or not 16 <= path.stat().st_size <= _MAX_JPEG:
                return None
            with path.open('rb') as stream:
                if not verify_header(stream.read(3), '.jpg'):
                    return None
                stream.seek(-2, os.SEEK_END)
                return path if stream.read() == b'\xff\xd9' else None
        except (OSError, ValueError):
            return None

    def playback_file(self, key):
        if not isinstance(key, str) or not _PLAY_KEY.fullmatch(key):
            return None
        try:
            path = self._directory(self._playback) / key
            if not _linked(path) and path.is_file() and path.stat().st_size > 16:
                return path
        except (OSError, ValueError):
            pass
        return None

    def _compatible(self, path, stamp, key, media, ffmpeg, exportable, confirmed):
        """Only on a failed native playback. Never index, rename or replace the original."""
        result = dict(playback='/video-play/'+key)
        if self.playback_file(key):
            return result
        if not exportable:
            raise ValueError('此格式需要可用的 FFmpeg 和 FFprobe 才能兼容播放')
        if not confirmed and (media.duration > 180 or stamp[2] > 256*1024**2):
            return dict(confirm=True)
        if not _TRANSCODE.acquire(timeout=2):
            raise ValueError('另一段视频正在准备中，请稍后再试')
        try:
            if self.playback_file(key):
                return result
            folder = self._directory(self._playback, create=True)
            with TemporaryDirectory(prefix='.prepare-', dir=folder) as scratch:
                tmp = Path(scratch) / 'preview.mp4'
                command = [*_ffmpeg(ffmpeg), *_input(path), '-map', f'0:{media.video}', '-map', '0:a:0?',
                           '-map_metadata', '-1', '-map_chapters', '-1', '-sn', '-dn',
                           '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast',
                           '-threads:v', '2', '-pix_fmt', 'yuv420p', '-crf', '20', '-c:a', 'aac',
                           '-threads:a', '1', '-movflags', '+faststart', '-fs', '536870912', '-n', str(tmp)]
                _run(command, 300)
                if tmp.stat().st_size >= 512*1024**2:
                    raise ValueError('兼容副本过大，请使用本地播放器打开原片')
                if _stamp(path) != stamp:
                    raise ValueError('视频已变更，请重新打开')
                target = self._directory(folder) / key
                if not self.playback_file(key):
                    tmp.replace(target)
                # Only evict generated files, never exports or a file currently in use on Windows.
                used = target.stat().st_size
                copies = [p for p in folder.glob('*.mp4') if p != target and _PLAY_KEY.fullmatch(p.name)
                          and not _linked(p) and p.is_file()]
                for other in sorted(copies, key=lambda p:p.stat().st_mtime, reverse=True):
                    try:
                        used += other.stat().st_size
                        if used > 512*1024**2:
                            other.unlink()
                    except OSError:
                        pass
            return result
        except _PROCESS_ERRORS:
            raise ValueError('无法准备兼容画面，请在文件位置打开原片') from None
        finally:
            _TRANSCODE.release()

    def _registered(self, url, extensions):
        match = _MEDIA_URL.fullmatch(url) if isinstance(url, str) else None
        if not match or Path(match[1]).suffix not in extensions:
            return None
        try:
            path = self._visual.file(match[1])
            if path is not None and path.suffix.lower() == Path(match[1]).suffix and _local(path):
                return path
        except (OSError, RuntimeError):
            pass
        return None

    def _sidecar(self, url, video):
        cover = self._registered(url, _COVER_EXTS)
        if cover is None or cover.parent != video.parent:
            return ''
        try:
            stem = video.stem.casefold()
            cover_stem = cover.stem.casefold()
            if cover_stem in _GENERIC_STEMS:
                if any(p != video and p.suffix.lower() in VIDEOS and p.is_file()
                       for p in video.parent.iterdir()):
                    return ''
            elif cover_stem not in (stem, stem + '.cover', stem + '.poster'):
                return ''
            with cover.open('rb') as image:
                return url if verify_header(image.read(16), cover.suffix.lower()) else ''
        except OSError:
            return ''

    def _cached(self, identity, mode, render):
        key = hashlib.sha256(repr((1, identity, mode)).encode()).hexdigest() + '.jpg'
        metadata = self._cache / (key + '.json')
        if self.file(key):
            try:
                if not _linked(metadata) and metadata.is_file() and metadata.stat().st_size <= 64:
                    timestamp = json.loads(metadata.read_bytes())
                    if ((mode == 'embedded' and timestamp is None) or
                            (mode != 'embedded' and type(timestamp) in (int, float)
                             and _finite(timestamp) is not None and timestamp >= 0)):
                        return '/video-cover/' + key, timestamp
            except (OSError, TypeError, ValueError):
                pass
        image = render()
        if image is None:
            return None
        data, timestamp, _ = image
        try:
            path, stamp = identity[1:]
            if _stamp(path) == stamp:
                self._directory(self._cache, create=True)
                _atomic_write(self._cache / key, data)
                _atomic_write(metadata, json.dumps(timestamp).encode('ascii'))
                return '/video-cover/' + key, timestamp
        except (OSError, ValueError):
            pass
        return None

    def _poster(self, data, manual, identity, media, ffmpeg, exportable):
        if manual is not None:
            manual = media.at_end(manual, '封面时间超出视频时长')
        _, path, stamp = identity
        window = int(monotonic() // 30)
        response = dict(poster='', duration=media.duration, width=media.width, height=media.height,
                        time=None, source='none', exportable=exportable)

        def frame(index, seek=None):
            return _read_frame(ffmpeg, path, index, seek, stamp, window)

        def found(mode, cache_mode, render):
            cover = self._cached(identity, cache_mode, render)
            if cover:
                response.update(poster=cover[0], time=cover[1], source=mode)
            return cover is not None

        can_frame = ffmpeg and media.video is not None and media.width * media.height <= _MAX_PIXELS
        if can_frame and manual is not None:
            def manual_frame():
                image = frame(media.video, manual)
                if image is None and media.duration and media.duration - manual <= 0.25:
                    seek = max(0, min(manual, media.duration) - min(0.5, media.frame_interval * 1.5))
                    image = frame(media.video, seek)
                return image

            if found('manual', ('manual', round(manual, 6)), manual_frame):
                return response
        sidecar = self._sidecar(data.get('sidecar'), path)
        if sidecar:
            response.update(poster=sidecar, source='sidecar')
            return response
        if ffmpeg and media.embedded is not None and found(
                'embedded', 'embedded', lambda: frame(media.embedded)):
            return response
        if can_frame:
            def auto_frame():
                rng = random.Random(identity[0])
                # Probe across the timeline and retain the first usable black frame as a fallback.
                samples = [media.duration * (band + rng.uniform(0.1, 0.9)) / 4 for band in range(4)]
                rng.shuffle(samples)
                fallback = None
                for seek in dict.fromkeys([*samples, 0]):
                    image = frame(media.video, seek)
                    if image is not None and not image[2]:
                        return image
                    fallback = fallback or image
                return fallback

            found('auto', 'auto', auto_frame)
        return response

    def _export(self, data, bounds, path, stamp, media, ffmpeg, ffprobe, exportable):
        start, end = bounds
        if not ffmpeg or not ffprobe:
            raise ValueError('导出需要本机安装 FFmpeg 和 FFprobe')
        if not exportable:
            raise ValueError('当前视频或本机 FFmpeg 无法导出 MP4')
        if start >= media.duration:
            raise ValueError('裁剪范围超出视频时长')
        duration = media.at_end(end, '裁剪范围超出视频时长') - start
        name = data.get('name')
        if name is None or name == '':
            try:
                stem = folder_name(path.stem[:55].strip(' .') + ' - 片段')
            except ValueError:
                stem = '视频片段'
        else:
            stem = folder_name(name)
            if stem.lower().endswith('.mp4'):
                stem = folder_name(stem[:-4])
            if (getattr(os.path, 'isreserved', lambda value: False)(stem + '.mp4')
                    or re.fullmatch(r'(?:conin\$|conout\$|(?:com|lpt)[¹²³])(?:\..*)?', stem, re.I)):
                raise ValueError('请使用有效的片段文件名')
        folder = self._directory(self._exports, create=True)
        try:
            with TemporaryDirectory(prefix='.export-', dir=folder) as scratch:
                temp = Path(scratch) / 'clip.mp4'
                command = [*_ffmpeg(ffmpeg), '-ss', f'{start:.6f}', *_input(path), '-t', f'{duration:.6f}',
                           '-map', f'0:{media.video}', '-map', '0:a?', '-map_metadata', '-1',
                           '-map_chapters', '-1', '-sn', '-dn', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2',
                           '-c:v', 'libx264', '-threads:v', '2', '-preset', 'veryfast', '-crf', '20',
                           '-pix_fmt', 'yuv420p', '-fps_mode', 'passthrough', '-c:a', 'aac', '-threads:a', '1',
                           '-movflags', '+faststart', '-n', str(temp)]
                _run(command, 300)
                result = _probe(ffprobe, temp, _stamp(temp), 0)
                if result.video is None or not result.duration or result.audio != media.audio:
                    raise ValueError('片段没有可导出的画面或音轨，请检查裁剪范围')
                if _stamp(path) != stamp:
                    raise ValueError('视频已变更，请重新导出')
                self._directory(folder)
                for index in range(1, 1001):
                    target = folder / (f'{stem}.mp4' if index == 1 else f'{stem} - {index}.mp4')
                    try:
                        if sys.platform == 'win32':
                            temp.rename(target)
                        else:
                            os.link(temp, target)
                    except FileExistsError:
                        continue
                    return dict(path=str(target), name=target.name)
                raise ValueError('同名片段过多，请更换文件名')
        except subprocess.TimeoutExpired:
            raise ValueError('导出超时，请缩短片段后重试') from None
        except _PROCESS_ERRORS:
            raise ValueError('无法生成 MP4 片段，请检查视频和导出目录') from None

    def handle(self, data):
        """Dispatch a decoded JSON request from POST /video-tools."""
        op = data.get('op') if isinstance(data, dict) else None
        if op == 'reveal-exports':
            folder = self._directory(self._exports, create=True)
            try:
                if sys.platform == 'win32':
                    os.startfile(folder)
                else:
                    subprocess.Popen(['open' if sys.platform == 'darwin' else 'xdg-open', str(folder)])
            except OSError:
                raise ValueError('无法打开片段导出目录') from None
            return dict(ok=True)
        if op not in ('poster', 'export', 'playback'):
            raise ValueError('未知视频操作')
        manual = bounds = None
        if op == 'export':
            start = _seconds(data.get('start'), '起点')
            end = _seconds(data.get('end'), '终点')
            if end <= start:
                raise ValueError('终点须晚于起点')
            bounds = start, end
        elif data.get('time') is not None:
            manual = round(_seconds(data['time'], '封面时间'), 6)
        writing = op in ('export','playback')
        if writing:
            with self._jobs:
                self._active += 1
        acquired = False
        try:
            acquired = _WORKERS.acquire(timeout=8 if writing else 0)
            if not acquired:
                raise ValueError('视频处理繁忙，请稍后重试')
            url = data.get('url')
            path = self._registered(url, VIDEOS)
            if path is None:
                raise ValueError('请选择视觉库中已登记的本地视频')
            try:
                stamp = _stamp(path)
            except OSError:
                raise ValueError('视频已移动或不可读') from None
            ffmpeg, ffprobe = _tool('ffmpeg'), _tool('ffprobe')
            media = _probe(ffprobe, path, stamp, int(monotonic() // 60)) if ffprobe else _Media()
            exportable = False
            if ffmpeg and media.video is not None and media.duration and media.width * media.height <= _MAX_PIXELS:
                h264, aac = _mp4_encoders(ffmpeg)
                exportable = h264 and (aac or not media.audio)
            if op == 'export':
                return self._export(data, bounds, path, stamp, media, ffmpeg, ffprobe, exportable)
            key = hashlib.sha256(repr((url, stamp)).encode()).hexdigest()+'.mp4'
            if op == 'playback':
                return self._compatible(path, stamp, key, media, ffmpeg, exportable, data.get('confirm') is True)
            result = self._poster(data, manual, (url, path, stamp), media, ffmpeg, exportable)
            if self.playback_file(key):
                result['playback'] = '/video-play/' + key
            return result
        finally:
            if acquired:
                _WORKERS.release()
            if writing:
                with self._jobs:
                    self._active -= 1
                    self._jobs.notify_all()
