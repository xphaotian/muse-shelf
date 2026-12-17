"""Recycle one registered local file and restore that exact Windows Shell item.

Only called on Windows. The ID list comes from the Shell, remains in process
memory and is never supplied by the browser. No scan of the Recycle Bin.
"""
from contextlib import ExitStack, contextmanager
import ctypes as c
import msvcrt
from pathlib import Path
import os
import uuid


def _guid(value):
    return c.create_string_buffer(uuid.UUID(value).bytes_le)


_FILE_OP = _guid('3ad05575-8857-4850-9277-11b85bdb8e09')
_I_FILE_OP = _guid('947aab5f-0a5c-4c13-b4d6-4bf7836fc9f8')
_I_ITEM = _guid('43826d1e-e718-42ee-bc55-a1e261c37bfe')
_SINK = _guid('04b0f1a7-9490-44bc-96e1-4296a31252e2')
_UNKNOWN = _guid('00000000-0000-0000-c000-000000000046')
_P, _HR, _U = c.c_void_p, c.c_long, c.c_uint
_CALL = c.WINFUNCTYPE
_ole, _shell = c.OleDLL('ole32'), c.OleDLL('shell32')
_ole.CoUninitialize.restype = None
_free = c.WinDLL('ole32').CoTaskMemFree
_free.argtypes, _free.restype = [_P], None
_size = c.WinDLL('shell32').ILGetSize
_size.argtypes, _size.restype = [_P], _U
_CANCEL = -2147467260  # E_ABORT
_NO_UI = 0x0614
_SINGLE_FILE = 0x1000 | 0x2000 | 0x8000 | 0x100000  # no recursion/connected files, early failure
_RECYCLE = 0x00080000 | 0x0040  # FOFX_RECYCLEONDELETE | FOF_ALLOWUNDO
_RENAME_ON_COLLISION = 0x0008


def read_shared(path):
    """Open read-only, allowing Windows to move this file during playback."""
    kernel = c.WinDLL('kernel32',use_last_error=True)
    create = kernel.CreateFileW
    create.argtypes = [c.c_wchar_p, _U, _U, _P, _U, _U, _P]
    create.restype = _P
    # GENERIC_READ, FILE_SHARE_READ | WRITE | DELETE, OPEN_EXISTING
    handle = create(str(path),0x80000000,7,None,3,0,None)
    if handle == _P(-1).value:
        raise c.WinError(c.get_last_error())
    try:
        fd = msvcrt.open_osfhandle(handle, os.O_RDONLY | os.O_BINARY)
    except OSError:
        kernel.CloseHandle(_P(handle))
        raise
    return os.fdopen(fd,'rb')


def _invoke(obj, slot, types=(), *args):
    table = c.cast(obj, c.POINTER(c.POINTER(_P))).contents
    code = _CALL(_HR, _P, *types)(table[slot])(obj, *args)
    if code < 0:
        raise OSError('Shell HRESULT 0x%08X' % (code & 0xffffffff))
    return code


@contextmanager
def _operation():
    _ole.CoInitializeEx(None, 2)  # STA on this request thread
    with ExitStack() as stack:
        stack.callback(_ole.CoUninitialize)

        def acquire(fn, *args):
            obj = _P()
            fn(*args, c.byref(obj))
            stack.callback(_invoke, obj, 2)  # IUnknown.Release
            return obj

        def item(path):
            return acquire(_shell.SHCreateItemFromParsingName, str(path), None, _I_ITEM)

        op = acquire(_ole.CoCreateInstance, _FILE_OP, None, 1, _I_FILE_OP)
        yield op, item, acquire


def _path(obj):
    name = _P()
    _invoke(obj, 5, (_U, _P), 0x80058000, c.byref(name))  # SIGDN_FILESYSPATH
    try:
        return Path(c.wstring_at(name))
    finally:
        _free(name)


class _Progress:
    """IFileOperationProgressSink. Veto a permanent-delete plan before it starts."""

    def __init__(self, path, stamp):
        self.path, self.stamp = path, stamp
        self.pidl = self.recycled = None
        self.refs = 1

        def query(ptr, iid, out):
            if c.string_at(iid, 16) not in (_SINK.raw[:16], _UNKNOWN.raw[:16]):
                out[0] = None
                return -2147467262  # E_NOINTERFACE
            out[0] = ptr
            ref(ptr, 1)
            return 0

        def ref(ptr, delta):
            self.refs += delta
            return self.refs

        def method(fn, *args):
            return _CALL(_HR, _P, *args)(fn)

        def ok(*args):
            return method(lambda *_: 0, *args)

        # IUnknown, Start/Finish, Rename/Move/Copy, Delete, New, progress and timers.
        self.methods = [
            method(query, _P, c.POINTER(_P)), method(lambda p: ref(p, 1)), method(lambda p: ref(p, -1)),
            ok(), ok(_HR), ok(_U, _P, _P), ok(_U, _P, _P, _HR, _P),
            ok(_U, _P, _P, _P), ok(_U, _P, _P, _P, _HR, _P),
            ok(_U, _P, _P, _P), ok(_U, _P, _P, _P, _HR, _P),
            method(self.before, _U, _P), method(self.after, _U, _P, _HR, _P),
            ok(_U, _P, _P), ok(_U, _P, _P, _P, _U, _HR, _P), ok(_U, _U), ok(), ok(), ok()
        ]
        self.vtable = (_P * len(self.methods))(*(c.cast(fn, _P) for fn in self.methods))
        self.pointer = c.pointer(c.cast(self.vtable, _P))

    def before(self, _, flags, item):
        try:
            # TSF_DELETE_RECYCLE_IF_POSSIBLE must be set even on a retry.
            if flags & 0x80 and _path(_P(item)) == self.path and same_file(self.path, self.stamp):
                return 0
        except Exception:
            pass
        return _CANCEL

    def after(self, _, flags, item, status, created):
        if status < 0 or not created:
            return 0
        try:
            out = _P()
            _shell.SHGetIDListFromObject(_P(created), c.byref(out))
            try:
                self.pidl = c.string_at(out, _size(out))
            finally:
                _free(out)
            self.recycled = _path(_P(created))
        except Exception:
            return _CANCEL
        return 0


def same_file(path, stamp):
    try:
        current = path.stat(follow_symlinks=False)
        return (os.path.samestat(current, stamp) and current.st_size == stamp.st_size
                and current.st_mtime_ns == stamp.st_mtime_ns)
    except OSError:
        return False


def recycle(path, stamp):
    if (len(path.drive) != 2 or c.windll.kernel32.GetDriveTypeW(path.anchor) != 3
            or not stamp.st_ino or not same_file(path, stamp)):
        raise ValueError('需要支持 Windows 回收站的本地磁盘，已取消删除')
    if getattr(stamp,'st_file_attributes',0) & 1:
        raise ValueError('文件为只读，已取消删除')
    # An extra NTFS name costs no file copy. Even if the Shell cannot recycle
    # (disabled bin, quota, etc.), retain the original until recycling is proven.
    sink = _Progress(path, stamp)
    guard = path.with_name('.muse-' + uuid.uuid4().hex + '.keep')
    try:
        os.link(path, guard)
    except OSError:
        raise ValueError('无法建立恢复保护，已取消删除。请检查磁盘格式和目录权限') from None
    try:
        if not same_file(guard, stamp):
            raise ValueError('素材已变化，请刷新后重试')
        with _operation() as (op, item, acquire):
            _invoke(op, 5, (_U,), _NO_UI | _SINGLE_FILE | _RECYCLE)
            _invoke(op, 18, (_P, _P), item(path), sink.pointer)  # DeleteItem
            _invoke(op, 21)  # PerformOperations
        if not sink.pidl or not sink.recycled or not same_file(sink.recycled, stamp) or path.exists():
            raise ValueError('系统未能确认移入回收站，已取消删除')
        return sink.pidl
    finally:
        # Never remove the only remaining name, including if another program
        # edited or replaced the source while Windows was checking permissions.
        if not guard.is_symlink() and os.path.samestat(guard.stat(), stamp):
            if ((path.is_file() and not path.is_symlink() and path.samefile(guard))
                    or (sink.recycled and same_file(sink.recycled, stamp))):
                guard.unlink()  # Verified redundant temporary link only.
            elif not os.path.lexists(path):
                guard.rename(path)
            else:
                raise ValueError('原位置已被占用，保护文件保留在 ' + str(guard))


def restore(path, stamp, pidl):
    if os.path.lexists(path):
        raise ValueError('原位置已有同名文件，请先将它移开，再按 Ctrl+Z')
    with _operation() as (op, item, acquire):
        recycled = acquire(_shell.SHCreateItemFromIDList, pidl, _I_ITEM)
        if not same_file(_path(recycled), stamp):
            raise FileNotFoundError('回收站里已找不到原文件')
        _invoke(op, 5, (_U,), _NO_UI | _SINGLE_FILE | _RENAME_ON_COLLISION)
        _invoke(op, 14, (_P, _P, c.c_wchar_p, _P), recycled, item(path.parent), path.name, None)
        _invoke(op, 21)
    if not same_file(path, stamp):
        raise ValueError('未能恢复到原位置，请检查原目录和回收站')
