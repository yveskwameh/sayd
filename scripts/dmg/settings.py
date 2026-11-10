# The Sayd installer window, written straight into the dmg by dmgbuild (no Finder automation, so newer
# macOS versions can't drop the view settings). Used by scripts/make-dmg.sh, which passes:
#   app      the notarised Sayd.app
#   bg       the background picture, background.png (dmgbuild adds background@2x.png for Retina)
#   volicon  the app icon for the disk
# Design: option B2, Yves approved 10 Nov 2026. The icon positions match the tiles drawn in the picture,
# so change both together. The name chips in the picture sit 73.5 pt below each icon centre, where Finder
# draws a 12 pt label under a 112 pt icon (measured on the real window, 10 Nov 2026); keep icon_size and
# text_size as they are, or move the chips in the picture.
import os.path

app = defines['app']
volume_icon = defines.get('volicon')

format = 'UDZO'
filesystem = 'HFS+'
files = [app]
symlinks = {'Applications': '/Applications'}
# No hide_extensions: it sets the "extension hidden" flag in the app folder's Finder info, and the strict
# signature check (publish-mac-update.sh) rejects any app carrying Finder info. Finder hides .app anyway.
if volume_icon and os.path.exists(volume_icon):
    icon = volume_icon

background = defines['bg']

# Finder counts the title bar in the window height, so the window is the picture (640 x 448) plus the bar.
window_rect = ((200, 120), (640, 448 + 28))
default_view = 'icon-view'
show_status_bar = False
show_tab_view = False
show_toolbar = False
show_pathbar = False
show_sidebar = False
sidebar_width = 0

arrange_by = None
grid_offset = (0, 0)
grid_spacing = 100
scroll_position = (0, 0)
label_pos = 'bottom'
text_size = 12
icon_size = 112
show_icon_preview = False
include_icon_view_settings = True
include_list_view_settings = False

icon_locations = {
    os.path.basename(app): (168, 214),
    'Applications': (472, 214),
}
