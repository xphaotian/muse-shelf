"""Install only the bundled, public reader skill. No network, expert or account access."""
from pathlib import Path
from tempfile import TemporaryDirectory
import shutil
import sys

BUNDLE = Path(__file__).resolve().parent / 'skills' / 'muse-zabu'
FILES = ('SKILL.md', 'agents/openai.yaml', 'references/guide.md', 'references/diary.md')


def regular(path):
    return path.is_file() and not path.is_symlink() and path.resolve() == path


def install(home):
    base = home / '.workbuddy'
    skills = base / 'skills'
    dest = skills / BUNDLE.name
    if not base.is_dir() or skills.resolve() != skills:
        raise ValueError('请先启动并登录 WorkBuddy。目录不同或使用链接时，请在客户端手动导入 skills/muse-zabu。')
    if not all(regular(BUNDLE / f) for f in FILES):
        raise ValueError('随包操作卡不完整，请重新核对并完整解压。')
    if dest.exists() or dest.is_symlink():
        if (dest.resolve() == dest and all(regular(dest / f) and
                (dest / f).read_bytes() == (BUNDLE / f).read_bytes() for f in FILES)):
            return '已存在相同版本，未改动。'
        raise ValueError('已有不同版本或同名目录，未覆盖。请先核对，保留旧版或备份后手动导入。')
    skills.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=skills, prefix='.muse-') as temp:
        stage = Path(temp) / BUNDLE.name
        for f in FILES:
            output = stage / f
            output.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(BUNDLE / f, output)
        stage.rename(dest)
    return '已复制 muse-zabu。请在 WorkBuddy 核对是否已启用；专家创建和书房连接另行确认。'


if __name__ == '__main__':
    try:
        print(install(Path.home().resolve()))
    except (OSError, ValueError) as exc:
        sys.exit(str(exc))
