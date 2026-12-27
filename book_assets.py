"""Public, shipped reader assets only. Only explicit collections use the separate same-origin reading store."""
READER = frozenset('index.html launch.js reader.js reader.css study.js study.css room.js room.css leaves.js selections.js notes.js ebook.js pdf.js document.js word-worker.js'.split())
LIBRARIES = frozenset('foliate.js pdf.js pdf.worker.js pdf-text.css word-classic.js word-modern.js'.split())
RESOURCES = {'cmaps':'.bcmap', 'iccs':'.icc', 'standard_fonts':'.pfb','wasm':'.wasm'}


def is_book_asset(root, path):
    """The caller resolves the requested path before applying the allow-list."""
    if path.parent == root/'books':
        return path.name in READER
    vendor = root/'vendor'/'books'
    if path.parent == vendor:
        return path.name in LIBRARIES
    return (path.parent.parent == vendor and
            RESOURCES.get(path.parent.name) == path.suffix and ':' not in path.name)
