# The Sayd installer window, written straight into the dmg by dmgbuild (no Finder automation, so newer
# macOS versions can't drop the view settings). Used by scripts/make-dmg.sh, which passes:
#   app      the notarised Sayd.app
#   bg       the background picture, background.png (dmgbuild adds background@2x.png for Retina)
#   volicon  the app icon for the disk
# Design: option B2, Yves approved 10 Nov 2026. The icon positions match the tiles drawn in the picture,
# so change both together.
import os.path

app = defines['app']
volume_icon = defines.get('volicon')

format = 'UDZO'
filesystem = 'HFS+'
files = [app]
symlinks = {'Applications': '/Applications'}
hide_extensions = [os.path.basename(app)]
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
