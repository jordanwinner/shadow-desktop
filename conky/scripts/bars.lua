-- Barres pleines arrondies pour le HUD (couleurs = jauges du Dynamic Island v2)
-- Positions en pixels de la fenetre conky : a recaler si la police / le DPI change
-- (capture : DISPLAY=:0 import -window <id> out.png ; id via xwininfo -root -tree | grep conky)
require 'cairo'
pcall(require, 'cairo_xlib')

local BAR_X, BAR_W, BAR_H = 125, 132, 6
local BARS = {
    -- {variable conky, centre y, couleur RGB}
    {'${cpu cpu0}',        73,  {0x7c, 0x6c, 0xff}},   -- CPU  Éclipse
    {'${memperc}',         95,  {0xb7, 0xa9, 0xff}},   -- RAM  aura
    {'${fs_used_perc /}',  117, {0x56, 0xd8, 0xf0}},   -- DISK cyan Éclipse
}
local DANGER = {0xff, 0x4d, 0x8d}

local function rounded(cr, x, y, w, h)
    local r = h / 2
    if w < h then w = h end
    cairo_new_sub_path(cr)
    cairo_arc(cr, x + w - r, y + r, r, -math.pi / 2, math.pi / 2)
    cairo_arc(cr, x + r, y + r, r, math.pi / 2, 3 * math.pi / 2)
    cairo_close_path(cr)
end

local function rgb(cr, c, a)
    cairo_set_source_rgba(cr, c[1] / 255, c[2] / 255, c[3] / 255, a)
end

function conky_bars()
    if conky_window == nil then return end
    local cs = cairo_xlib_surface_create(conky_window.display, conky_window.drawable,
        conky_window.visual, conky_window.width, conky_window.height)
    local cr = cairo_create(cs)

    for _, b in ipairs(BARS) do
        local v = tonumber(conky_parse(b[1])) or 0
        v = math.max(0, math.min(100, v))
        local y = b[2] - BAR_H / 2

        -- rail
        cairo_set_source_rgba(cr, 1, 1, 1, 0.12)
        rounded(cr, BAR_X, y, BAR_W, BAR_H)
        cairo_fill(cr)

        -- remplissage
        if v > 0 then
            rgb(cr, v >= 90 and DANGER or b[3], 1)
            rounded(cr, BAR_X, y, BAR_W * v / 100, BAR_H)
            cairo_fill(cr)
        end
    end

    cairo_destroy(cr)
    cairo_surface_destroy(cs)
end
