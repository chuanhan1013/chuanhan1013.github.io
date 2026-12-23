"""Where downloads, bakes and the Python environment go: next to the repository, because the dev server watches everything in it."""
import os
WORK = os.path.join(os.path.abspath(os.environ.get('BUILDING_WORK', os.path.join(os.path.dirname(__file__), '../../../building-work'))), '')
