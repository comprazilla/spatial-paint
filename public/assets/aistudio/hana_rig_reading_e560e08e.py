#!/usr/bin/env python3
"""
Animated 2.5D SVG Rig of Hana seated on a commuter train bench reading a hardcover book.

Exports:
  - get_defs() -> str
  - render_hana(t: float, motion: dict, duration: float = 10.0) -> str

Matches Hana's exact Character Bible palette, proportions, face/hair/outfit geometry
from personagem_humana_2d/draw_seated.py, adapted with:
  - Grounded bench & floor contact shadows
  - Periodic 10s reading performance arc (reading -> sunlit window glance -> reading + page turn)
  - Secondary hair sway & bookmark ribbon sway
  - Clipped iris tracking & crisp 0.22s anime blinks
  - Dynamically computed cubic Bezier turning page + coordinated arm/hand rig
"""

from __future__ import annotations

import math
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont

# Exact shared Hana Character Bible Palette (+ hardcover book colors)
C = {
    "ink": "#2E2826",
    # Skin
    "skin_lit": "#FDE2D0",
    "skin_shad": "#E0B49B",
    "skin_blush": "#F6B6A6",
    "skin_ink": "#5E4036",
    # Eyes (warm honey-amber)
    "iris_top": "#3A2214",
    "iris_mid": "#8C5328",
    "iris_glow": "#D6984F",
    "sclera": "#FAFAF7",
    "lash": "#2D1D16",
    "white": "#FFFFFF",
    # Hair (chestnut brown)
    "hair_hi": "#A67B62",
    "hair_lit": "#6E4B3B",
    "hair_mid": "#56382B",
    "hair_shad": "#3C251C",
    "hair_deep": "#291812",
    "hair_ink": "#2A1914",
    # Hairpin
    "pin_lit": "#E5C98B",
    "pin_shad": "#9E7F47",
    # Inner crewneck top
    "top_lit": "#F7F3EA",
    "top_shad": "#DBD3C4",
    # Open knit slate-navy cardigan
    "card_lit": "#4C6682",
    "card_base": "#384E68",
    "card_shad": "#26374B",
    "card_deep": "#1A2636",
    "card_rib": "#2E4158",
    "button": "#EDE5D6",
    # Khaki-camel A-line skirt & belt
    "skirt_lit": "#CEAE8B",
    "skirt_base": "#B6936F",
    "skirt_shad": "#8C6C4C",
    "skirt_deep": "#6A5036",
    "belt": "#4C3325",
    "buckle": "#CBB58B",
    # Mid-shin crew socks
    "sock_lit": "#F5F2EC",
    "sock_shad": "#D6D0C6",
    # Casual low-top sneakers
    "shoe_lit": "#F4F2EE",
    "shoe_shad": "#D5D1C9",
    "shoe_navy": "#384E68",
    "shoe_navy_dark": "#26374B",
    "midsole": "#E6E2DA",
    "outsole": "#8E8981",
    # Hardcover book & silk bookmark
    "book_cover": "#7C2D36",
    "book_cover_dark": "#581C24",
    "book_cover_hi": "#963E48",
    "book_page_lit": "#FAF5E8",
    "book_page_mid": "#F2EAD8",
    "book_page_edge": "#E4DAC6",
    "book_page_shad": "#D2C5AE",
    "book_text": "#6B5E52",
    "book_ribbon": "#B8343E",
    "book_ribbon_dark": "#88222B",
}

# Shared geometric paths (local 400x600 space matching draw_seated.py)
BACK_HAIR_D = (
    "M 176,108 C 169,128 168,154 170,174 "
    "C 170,184 168,194 166,202 C 169,200 172,196 174,191 "
    "C 175,198 177,204 181,207 C 183,203 184,197 185,193 "
    "L 223,196 C 224,202 227,207 231,210 "
    "C 233,205 234,199 235,194 C 237,199 239,202 242,204 "
    "C 240,194 238,182 237,168 C 237,142 231,116 215,105 Z"
)

FACE_D = (
    "M 175.5,120 C 180,104 217,104 224.5,124 "
    "C 226,134 225,144 221.0,152.0 "
    "C 215.0,160.5 203.5,165.8 194.5,166.0 "
    "C 186.5,165.6 179.5,159.5 176.5,151.5 "
    "C 174.0,144.5 173.8,133.5 175.5,120 Z"
)

FRONT_HAIR_D = (
    "M 199,96 C 176,96.5 165,114 166,136 "
    "C 166.5,152 169.5,169 175.5,183.5 C 176.5,184.5 177.8,184.0 178.0,181.5 "
    "C 176.2,170 175.5,156 176,142 C 176.5,136 178,132 180.5,129 "
    "C 181.0,132 182.0,134 183.5,134.5 C 185.5,130 187.5,125.5 190,121.5 "
    "C 190.5,126 191.5,129.5 193.5,132.5 C 196,128.5 198.2,124 200,119 "
    "C 201.5,125.5 204,130.5 207.5,133.5 C 208.8,129 209.5,124 209.8,120.5 "
    "C 213.5,126 217,131.5 220.5,135.5 C 222.2,138 222.5,141 222.0,145 "
    "C 221.2,153 218.0,165 212.5,176 C 217.5,171 221.5,163 223.5,154 "
    "C 224.5,149 224.2,140 222.5,133 C 225.5,134 228.5,136 230.5,140 "
    "C 231.0,151 228.5,165 224.0,176 C 229.5,169 233.0,157 233.5,144 "
    "C 234.5,120 223,96 199,96 Z"
)

TORSO_D = (
    "M 186,184 C 192,191 204,191 210,183 "
    "L 225,189 L 228,224 C 226,242 226,256 227,272 "
    "L 180,274 C 180,252 180,234 178,216 L 179,190 Z"
)

SKIRT_D = (
    "M 180,266 C 196,270 213,269 229,264 "
    "C 237,288 242,314 244,334 C 245,344 242,354 237,361 "
    "C 224,367 205,371 187,371 C 181,371 177,366 174,361 "
    "C 168,363 161,363 156,359 C 150,361 142,360 137,354 "
    "C 135,348 138,339 144,332 C 156,317 170,295 178,274 Z"
)

CARD_LEFT_D = (
    "M 188,184 L 175,188 C 172,212 172,238 172,264 "
    "L 172,294 C 178,296 185,297 192,297 "
    "C 191,272 190,242 190,214 C 190,200 189,190 188,184 Z"
)

CARD_RIGHT_D = (
    "M 212,183 C 220,184 227,187 232,192 "
    "C 236,206 238,226 238,248 C 238,266 241,284 247,305 "
    "C 251,318 253,332 251,343 C 246,350 238,354 229,353 "
    "C 223,350 220,344 218,336 C 213,328 207,314 203,300 "
    "C 200,284 200,262 202,240 C 204,218 207,199 212,183 Z"
)

FAR_SHOE_D = (
    "M 134,500 C 141,503 148,503 154,500 L 155,514 C 156,520 156,524 154,528 "
    "C 148,530 138,531 127,531 C 118,531 113,529 112,526 "
    "C 112,522 117,518 124,514 C 129,510 132,505 134,500 Z"
)

NEAR_SHOE_D = (
    "M 161,508 C 168,511 176,511 182,507 L 184,522 C 185,528 184,534 182,538 "
    "C 175,540 164,541 153,541 C 143,541 138,539 137,535 "
    "C 137,531 142,526 149,522 C 154,518 158,513 161,508 Z"
)


# ----------------------------------------------------------------------
# Math & Easing Helpers (Strictly Periodic & Deterministic)
# ----------------------------------------------------------------------
def _clamp(x: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return lo if x < lo else (hi if x > hi else x)


def _lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def _smootherstep(x: float) -> float:
    t = _clamp(x, 0.0, 1.0)
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def _window_pulse(tau: float, t_start: float, t_peak_in: float, t_peak_out: float, t_end: float) -> float:
    """Smooth 0 -> 1 -> 0 plateau envelope inside [t_start, t_end]."""
    if tau <= t_start or tau >= t_end:
        return 0.0
    if tau < t_peak_in:
        return _smootherstep((tau - t_start) / (t_peak_in - t_start))
    if tau <= t_peak_out:
        return 1.0
    return 1.0 - _smootherstep((tau - t_peak_out) / (t_end - t_peak_out))


def _blink_amount(tau: float, centers: tuple[float, ...] = (1.85, 4.35, 8.85), half_dur: float = 0.11) -> float:
    """Crisp 0.22s symmetric anime blink curve returning 0 (open) .. 1 (closed)."""
    val = 0.0
    for c in centers:
        d = abs(tau - c)
        if d < half_dur:
            # Raised cosine pulse: fast snap close and clean open
            s = math.cos(0.5 * math.pi * (d / half_dur))
            val = max(val, s * s)
    return val


def _pt_lerp(p0: tuple[float, float], p1: tuple[float, float], t: float) -> tuple[float, float]:
    return (_lerp(p0[0], p1[0], t), _lerp(p0[1], p1[1], t))


def _pt_add(p: tuple[float, float], dx: float, dy: float) -> tuple[float, float]:
    return (p[0] + dx, p[1] + dy)


# ----------------------------------------------------------------------
# Public Export 1: get_defs() -> str
# ----------------------------------------------------------------------
def get_defs() -> str:
    """Return SVG <defs> block with all IDs strictly prefixed with `hana_`."""
    return f'''    <radialGradient id="hana_blushGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="{C['skin_blush']}" stop-opacity="0.72"/>
      <stop offset="65%" stop-color="{C['skin_blush']}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="{C['skin_blush']}" stop-opacity="0"/>
    </radialGradient>

    <linearGradient id="hana_irisGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="{C['iris_top']}"/>
      <stop offset="48%" stop-color="{C['iris_mid']}"/>
      <stop offset="86%" stop-color="{C['iris_glow']}"/>
      <stop offset="100%" stop-color="{C['iris_mid']}"/>
    </linearGradient>

    <radialGradient id="hana_contactShadowGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#1E1714" stop-opacity="0.34"/>
      <stop offset="65%" stop-color="#1E1714" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#1E1714" stop-opacity="0"/>
    </radialGradient>

    <linearGradient id="hana_bookCoverGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="{C['book_cover_hi']}"/>
      <stop offset="45%" stop-color="{C['book_cover']}"/>
      <stop offset="100%" stop-color="{C['book_cover_dark']}"/>
    </linearGradient>

    <linearGradient id="hana_coverLeftGrad" x1="0%" y1="0%" x2="100%" y2="20%">
      <stop offset="0%" stop-color="#69232C"/>
      <stop offset="100%" stop-color="#4E161E"/>
    </linearGradient>

    <linearGradient id="hana_coverRightGrad" x1="0%" y1="0%" x2="100%" y2="15%">
      <stop offset="0%" stop-color="#8D3640"/>
      <stop offset="100%" stop-color="#68202A"/>
    </linearGradient>

    <linearGradient id="hana_spineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#4A141B"/>
      <stop offset="50%" stop-color="#8A343E"/>
      <stop offset="100%" stop-color="#4A141B"/>
    </linearGradient>

    <linearGradient id="hana_bookPageLeftGrad" x1="0%" y1="0%" x2="100%" y2="10%">
      <stop offset="0%" stop-color="{C['book_page_lit']}"/>
      <stop offset="72%" stop-color="{C['book_page_mid']}"/>
      <stop offset="100%" stop-color="{C['book_page_shad']}"/>
    </linearGradient>

    <linearGradient id="hana_bookPageRightGrad" x1="0%" y1="0%" x2="100%" y2="5%">
      <stop offset="0%" stop-color="{C['book_page_shad']}"/>
      <stop offset="20%" stop-color="{C['book_page_mid']}"/>
      <stop offset="85%" stop-color="{C['book_page_lit']}"/>
      <stop offset="100%" stop-color="{C['book_page_edge']}"/>
    </linearGradient>

    <linearGradient id="hana_turnPageFrontGrad" x1="0%" y1="0%" x2="100%" y2="20%">
      <stop offset="0%" stop-color="{C['book_page_edge']}"/>
      <stop offset="45%" stop-color="{C['book_page_lit']}"/>
      <stop offset="100%" stop-color="{C['book_page_mid']}"/>
    </linearGradient>

    <linearGradient id="hana_turnPageBackGrad" x1="0%" y1="0%" x2="100%" y2="15%">
      <stop offset="0%" stop-color="{C['book_page_shad']}"/>
      <stop offset="48%" stop-color="{C['book_page_mid']}"/>
      <stop offset="100%" stop-color="{C['book_page_lit']}"/>
    </linearGradient>

    <clipPath id="hana_clipBackHair"><path d="{BACK_HAIR_D}"/></clipPath>
    <clipPath id="hana_clipFace"><path d="{FACE_D}"/></clipPath>
    <clipPath id="hana_clipFrontHair"><path d="{FRONT_HAIR_D}"/></clipPath>
    <clipPath id="hana_clipLeftEye">
      <path d="M 178.8,138.2 C 181.0,134.8 187.6,134.8 189.8,138.2 C 189.8,141.6 187.5,144.0 184.2,144.0 C 180.8,144.0 178.6,141.6 178.8,138.2 Z"/>
    </clipPath>
    <clipPath id="hana_clipRightEye">
      <path d="M 201.5,138.0 C 204.4,134.4 212.8,134.4 215.6,137.8 C 215.8,141.6 213.0,144.2 208.6,144.2 C 204.2,144.2 201.4,141.6 201.5,138.0 Z"/>
    </clipPath>
    <clipPath id="hana_clipTorso"><path d="{TORSO_D}"/></clipPath>
    <clipPath id="hana_clipSkirt"><path d="{SKIRT_D}"/></clipPath>
    <clipPath id="hana_clipCardLeft"><path d="{CARD_LEFT_D}"/></clipPath>
    <clipPath id="hana_clipCardRight"><path d="{CARD_RIGHT_D}"/></clipPath>
    <clipPath id="hana_clipFarShoe"><path d="{FAR_SHOE_D}"/></clipPath>
    <clipPath id="hana_clipNearShoe"><path d="{NEAR_SHOE_D}"/></clipPath>'''


# ----------------------------------------------------------------------
# Sub-renderers: Animated Eyes, Book + Turning Page, Adapted Arms
# ----------------------------------------------------------------------
def _render_eyes(dx: float, dy: float, blink: float) -> list[str]:
    """Render clipped sclera, shifting honey-amber irises, and crisp 0..1 anime blink."""
    out: list[str] = []
    a = out.append
    a('        <g id="layer_eyes">')

    # Eyebrows & eyelid creases shift slightly down during blink
    brow_dy = 1.15 * blink
    crease_dy = 2.6 * blink

    # ---- Far eye (viewer-left) ----
    a(
        f'          <path d="M 179.5,{132.6 + crease_dy:.2f} C 182.5,{131.4 + crease_dy:.2f} '
        f'186.5,{131.5 + crease_dy:.2f} 189.2,{132.8 + crease_dy:.2f}" '
        f'fill="none" stroke="{C["skin_ink"]}" stroke-width="0.6" opacity="{0.65 * (1.0 - 0.55 * blink):.2f}"/>'
    )
    a(
        f'          <path d="M 178.2,{129.8 + brow_dy:.2f} C 182.2,{128.3 + brow_dy:.2f} '
        f'186.5,{128.4 + brow_dy:.2f} 189.8,{129.6 + brow_dy:.2f}" '
        f'fill="none" stroke="{C["hair_ink"]}" stroke-width="1.0" stroke-linecap="round"/>'
    )

    if blink < 0.96:
        # Sclera & iris visible when not fully closed
        a(
            f'          <path d="M 178.8,138.2 C 181.0,134.8 187.6,134.8 189.8,138.2 '
            f'C 189.8,141.6 187.5,144.0 184.2,144.0 C 180.8,144.0 178.6,141.6 178.8,138.2 Z" '
            f'fill="{C["sclera"]}"/>'
        )
        a('          <g clip-path="url(#hana_clipLeftEye)">')
        a(f'            <g transform="translate({dx:.2f}, {dy:.2f})">')
        a(
            f'              <ellipse cx="184.4" cy="139.2" rx="4.0" ry="4.3" '
            f'fill="url(#hana_irisGrad)" stroke="{C["iris_top"]}" stroke-width="0.65"/>'
        )
        a(f'              <ellipse cx="184.4" cy="139.3" rx="1.45" ry="1.8" fill="{C["lash"]}"/>')
        a(
            f'              <path d="M 179,134 L 189,134 L 189,138.2 C 186,137.5 182,137.5 179,138.2 Z" '
            f'fill="{C["iris_top"]}" opacity="0.58"/>'
        )
        a(f'              <circle cx="182.6" cy="137.5" r="1.2" fill="{C["white"]}"/>')
        a(f'              <circle cx="186.4" cy="141.7" r="0.62" fill="{C["white"]}" opacity="0.9"/>')
        a('            </g>')
        a(
            f'            <path d="M 177,133 L 191,133 L 191,{137.6 + 5.2 * blink:.2f} '
            f'C 187,{136.6 + 5.2 * blink:.2f} 182,{136.6 + 5.2 * blink:.2f} '
            f'177,{137.6 + 5.2 * blink:.2f} Z" fill="#E3DDD8"/>'
        )
        # Moving skin upper eyelid inside clipped eye socket
        if blink > 0.02:
            ul_end_y = _lerp(138.0, 142.3, blink)
            ul_ctrl_y = _lerp(134.2, 143.3, blink)
            a(
                f'            <path d="M 177,132 L 192,132 L 192,{ul_end_y:.2f} '
                f'C 187.8,{ul_ctrl_y:.2f} 180.8,{ul_ctrl_y:.2f} 177,{ul_end_y:.2f} Z" '
                f'fill="{C["skin_lit"]}"/>'
            )
            a(
                f'            <path d="M 177,{ul_end_y - 1.2:.2f} C 181,{ul_ctrl_y - 1.2:.2f} '
                f'188,{ul_ctrl_y - 1.2:.2f} 192,{ul_end_y - 1.2:.2f} L 192,{ul_end_y:.2f} '
                f'C 187.8,{ul_ctrl_y:.2f} 180.8,{ul_ctrl_y:.2f} 177,{ul_end_y:.2f} Z" '
                f'fill="{C["skin_shad"]}" opacity="0.55"/>'
            )
        a('          </g>')

    # Upper & lower lashlines for far eye
    f_ul_end_y = _lerp(138.0, 142.3, blink)
    f_ul_ctrl_y = _lerp(134.2, 143.4, blink)
    f_ll_end_y = _lerp(143.9, 142.5, blink)
    f_ll_mid_y = _lerp(144.3, 143.0, blink)
    if blink < 0.96:
        a(
            f'          <path d="M 181.2,{f_ll_end_y:.2f} C 183.8,{f_ll_mid_y:.2f} '
            f'186.2,{f_ll_mid_y:.2f} 188.2,{f_ll_end_y - 0.2:.2f}" '
            f'fill="none" stroke="{C["lash"]}" stroke-width="0.65" stroke-linecap="round"/>'
        )
    a(
        f'          <path d="M 178.2,{f_ul_end_y:.2f} C 180.8,{f_ul_ctrl_y:.2f} '
        f'187.8,{f_ul_ctrl_y:.2f} 190.2,{f_ul_end_y:.2f}" '
        f'fill="none" stroke="{C["lash"]}" stroke-width="{2.1 - 0.3 * blink:.2f}" stroke-linecap="round"/>'
    )

    # ---- Near eye (viewer-right) ----
    a(
        f'          <path d="M 203.4,{132.2 + crease_dy:.2f} C 207.2,{130.8 + crease_dy:.2f} '
        f'211.8,{130.9 + crease_dy:.2f} 215.2,{132.4 + crease_dy:.2f}" '
        f'fill="none" stroke="{C["skin_ink"]}" stroke-width="0.6" opacity="{0.65 * (1.0 - 0.55 * blink):.2f}"/>'
    )
    a(
        f'          <path d="M 202.0,{129.4 + brow_dy:.2f} C 206.8,{127.8 + brow_dy:.2f} '
        f'212.4,{128.0 + brow_dy:.2f} 216.6,{129.5 + brow_dy:.2f}" '
        f'fill="none" stroke="{C["hair_ink"]}" stroke-width="1.05" stroke-linecap="round"/>'
    )

    if blink < 0.96:
        a(
            f'          <path d="M 201.5,138.0 C 204.4,134.4 212.8,134.4 215.6,137.8 '
            f'C 215.8,141.6 213.0,144.2 208.6,144.2 C 204.2,144.2 201.4,141.6 201.5,138.0 Z" '
            f'fill="{C["sclera"]}"/>'
        )
        a('          <g clip-path="url(#hana_clipRightEye)">')
        a(f'            <g transform="translate({dx:.2f}, {dy:.2f})">')
        a(
            f'              <ellipse cx="208.5" cy="139.0" rx="4.8" ry="4.5" '
            f'fill="url(#hana_irisGrad)" stroke="{C["iris_top"]}" stroke-width="0.7"/>'
        )
        a(f'              <ellipse cx="208.5" cy="139.1" rx="1.7" ry="1.95" fill="{C["lash"]}"/>')
        a(
            f'              <path d="M 203,134 L 214,134 L 214,138.0 C 210.5,137.3 206.5,137.3 203,138.0 Z" '
            f'fill="{C["iris_top"]}" opacity="0.58"/>'
        )
        a(f'              <circle cx="206.0" cy="137.2" r="1.4" fill="{C["white"]}"/>')
        a(f'              <circle cx="210.8" cy="141.7" r="0.7" fill="{C["white"]}" opacity="0.9"/>')
        a('            </g>')
        a(
            f'            <path d="M 200,133 L 217,133 L 217,{137.4 + 5.2 * blink:.2f} '
            f'C 212,{136.4 + 5.2 * blink:.2f} 206,{136.4 + 5.2 * blink:.2f} '
            f'200,{137.4 + 5.2 * blink:.2f} Z" fill="#E3DDD8"/>'
        )
        if blink > 0.02:
            nr_end_y = _lerp(137.8, 142.2, blink)
            nr_ctrl_y = _lerp(133.6, 143.6, blink)
            a(
                f'            <path d="M 199,132 L 218,132 L 218,{nr_end_y:.2f} '
                f'C 213.0,{nr_ctrl_y:.2f} 204.0,{nr_ctrl_y:.2f} 199,{nr_end_y:.2f} Z" '
                f'fill="{C["skin_lit"]}"/>'
            )
            a(
                f'            <path d="M 199,{nr_end_y - 1.2:.2f} C 204,{nr_ctrl_y - 1.2:.2f} '
                f'213,{nr_ctrl_y - 1.2:.2f} 218,{nr_end_y - 1.2:.2f} L 218,{nr_end_y:.2f} '
                f'C 213.0,{nr_ctrl_y:.2f} 204.0,{nr_ctrl_y:.2f} 199,{nr_end_y:.2f} Z" '
                f'fill="{C["skin_shad"]}" opacity="0.55"/>'
            )
        a('          </g>')

    n_ul_l_y = _lerp(137.8, 142.2, blink)
    n_ul_r_y = _lerp(137.2, 141.9, blink)
    n_ul_ctrl_y = _lerp(133.6, 143.7, blink)
    n_ll_end_y = _lerp(144.1, 142.4, blink)
    n_ll_mid_y = _lerp(144.6, 143.2, blink)
    if blink < 0.96:
        a(
            f'          <path d="M 204.8,{n_ll_end_y:.2f} C 208.0,{n_ll_mid_y:.2f} '
            f'211.2,{n_ll_mid_y - 0.1:.2f} 213.4,{n_ll_end_y - 0.3:.2f}" '
            f'fill="none" stroke="{C["lash"]}" stroke-width="0.7" stroke-linecap="round"/>'
        )
    a(
        f'          <path d="M 200.8,{n_ul_l_y:.2f} C 204.0,{n_ul_ctrl_y:.2f} '
        f'213.0,{n_ul_ctrl_y:.2f} 216.8,{n_ul_r_y:.2f}" '
        f'fill="none" stroke="{C["lash"]}" stroke-width="{2.2 - 0.3 * blink:.2f}" stroke-linecap="round"/>'
    )
    wing_y0 = _lerp(136.5, 141.5, blink)
    wing_y1 = _lerp(135.8, 140.7, blink)
    a(
        f'          <path d="M 215.0,{wing_y0:.2f} L 217.8,{wing_y1:.2f}" '
        f'fill="none" stroke="{C["lash"]}" stroke-width="1.05" stroke-linecap="round"/>'
    )

    a('        </g>')
    return out


def _compute_book_geometry():
    """Return convex 3/4 book coordinates facing viewer (pages face Hana, burgundy cover+spine face viewer)."""
    return {
        "spine_top": (158.0, 274.5),
        "spine_bot": (153.0, 312.5),
        "left_top": (135.5, 267.5),
        "left_bot": (132.0, 302.0),
        "right_top": (197.5, 275.5),
        "right_bot": (191.0, 314.0),
    }


def _turning_page_state(p: float) -> dict:
    """
    Compute dynamically curved cubic Bezier turning page geometry rising ABOVE
    the top rim of the outward-facing hardcover book for progress p in [0, 1].
    """
    g = _compute_book_geometry()
    s_top = g["spine_top"]
    s_bot = g["spine_bot"]
    l_top = (g["left_top"][0] + 2.5, g["left_top"][1] - 2.5)
    l_bot = g["left_bot"]
    r_top = (g["right_top"][0] - 2.5, g["right_top"][1] - 3.0)
    r_bot = g["right_bot"]

    p_top = _clamp(p + 0.08 * math.sin(math.pi * p), 0.0, 1.0)
    p_bot = _clamp(p - 0.05 * math.sin(math.pi * p), 0.0, 1.0)

    def _arc_point(p0: tuple[float, float], p1: tuple[float, float], prog: float, lift: float) -> tuple[float, float]:
        phi = prog * math.pi
        half_span = 0.5 * (1.0 - math.cos(phi))
        bx = _lerp(p0[0], p1[0], half_span) + 2.5 * math.sin(phi)
        by = _lerp(p0[1], p1[1], half_span) - lift * math.sin(phi)
        return (bx, by)

    pt_top = _arc_point(r_top, l_top, p_top, lift=22.0)
    pt_bot = _arc_point(r_bot, l_bot, p_bot, lift=15.0)

    phi_t = p_top * math.pi
    phi_b = p_bot * math.pi

    c1_top = (
        _lerp(s_top[0] + 9.0, s_top[0] - 7.5, 0.5 * (1.0 - math.cos(phi_t))),
        s_top[1] - 6.0 - 15.0 * math.sin(phi_t),
    )
    c2_top = (
        pt_top[0] + 10.0 * math.cos(phi_t) - 2.5 * math.sin(phi_t),
        pt_top[1] - 6.0 * math.sin(phi_t) - 1.5,
    )

    c1_bot = (
        _lerp(s_bot[0] + 8.5, s_bot[0] - 6.5, 0.5 * (1.0 - math.cos(phi_b))),
        s_bot[1] - 3.5 - 11.0 * math.sin(phi_b),
    )
    c2_bot = (
        pt_bot[0] + 9.0 * math.cos(phi_b) - 2.0 * math.sin(phi_b),
        pt_bot[1] - 4.0 * math.sin(phi_b) - 1.0,
    )

    edge_mid_x = 0.5 * (pt_top[0] + pt_bot[0]) + 2.0 * math.sin(p * math.pi)
    edge_mid_y = 0.5 * (pt_top[1] + pt_bot[1]) - 1.5 * math.sin(p * math.pi)

    return {
        "s_top": (s_top[0], s_top[1] - 3.5),
        "s_bot": (s_bot[0], s_bot[1] - 1.0),
        "pt_top": pt_top,
        "pt_bot": pt_bot,
        "c1_top": c1_top,
        "c2_top": c2_top,
        "c1_bot": c1_bot,
        "c2_bot": c2_bot,
        "edge_ctrl_1": (edge_mid_x, _lerp(pt_top[1], edge_mid_y, 0.55)),
        "edge_ctrl_2": (edge_mid_x, _lerp(edge_mid_y, pt_bot[1], 0.45)),
        "p_mid": 0.5 * (p_top + p_bot),
    }


def _render_book(page_p: float, ribbon_sway: float) -> list[str]:
    """Render hardcover book with open pages facing Hana and burgundy cover + embossed spine facing viewer."""
    out: list[str] = []
    a = out.append
    g = _compute_book_geometry()
    s_top, s_bot = g["spine_top"], g["spine_bot"]
    l_top, l_bot = g["left_top"], g["left_bot"]
    r_top, r_bot = g["right_top"], g["right_bot"]

    a('      <g id="layer_book">')

    # 1. Inner cream fanned page stacks peeking ABOVE top rim (facing upward/inward toward Hana!)
    left_top_pages_d = (
        f"M {l_top[0] + 1.2:.2f},{l_top[1] + 0.5:.2f} "
        f"C {l_top[0] + 4.5:.2f},{l_top[1] - 5.2:.2f} {s_top[0] - 8.0:.2f},{s_top[1] - 7.8:.2f} "
        f"{s_top[0]:.2f},{s_top[1] - 4.5:.2f} "
        f"L {s_top[0]:.2f},{s_top[1] + 1.0:.2f} Z"
    )
    a(f'        <path d="{left_top_pages_d}" fill="{C["book_page_edge"]}" stroke="{C["ink"]}" stroke-width="0.75" stroke-linejoin="round"/>')

    right_top_pages_d = (
        f"M {s_top[0]:.2f},{s_top[1] - 4.5:.2f} "
        f"C {s_top[0] + 11.0:.2f},{s_top[1] - 8.2:.2f} {r_top[0] - 6.0:.2f},{r_top[1] - 6.8:.2f} "
        f"{r_top[0] - 1.2:.2f},{r_top[1] + 0.4:.2f} "
        f"L {s_top[0]:.2f},{s_top[1] + 1.0:.2f} Z"
    )
    a(f'        <path d="{right_top_pages_d}" fill="{C["book_page_lit"]}" stroke="{C["ink"]}" stroke-width="0.75" stroke-linejoin="round"/>')

    # Fine stacked page-edge lines & inner spine valley shadow along top page rim
    a(
        f'        <path d="M {l_top[0] + 3.2:.2f},{l_top[1] - 1.6:.2f} '
        f'C {l_top[0] + 8.0:.2f},{l_top[1] - 4.8:.2f} {s_top[0] - 6.0:.2f},{s_top[1] - 6.0:.2f} {s_top[0]:.2f},{s_top[1] - 3.2:.2f}" '
        f'fill="none" stroke="#A69984" stroke-width="0.6" opacity="0.85"/>'
    )
    a(
        f'        <path d="M {s_top[0]:.2f},{s_top[1] - 3.2:.2f} '
        f'C {s_top[0] + 11.0:.2f},{s_top[1] - 6.2:.2f} {r_top[0] - 8.0:.2f},{r_top[1] - 4.8:.2f} {r_top[0] - 3.2:.2f},{r_top[1] - 1.5:.2f}" '
        f'fill="none" stroke="#A69984" stroke-width="0.6" opacity="0.8"/>'
    )
    a(
        f'        <path d="M {s_top[0] - 3.0:.2f},{s_top[1] - 4.8:.2f} L {s_top[0]:.2f},{s_top[1] - 2.2:.2f} L {s_top[0] + 3.5:.2f},{s_top[1] - 4.6:.2f}" '
        f'fill="{C["book_page_shad"]}" opacity="0.75"/>'
    )

    # 2. Turning cream page rising cleanly FROM INSIDE behind cover & arching over top rim (6.1s .. 7.8s)
    if 0.005 < page_p < 0.995:
        tp = _turning_page_state(page_p)
        st, sb = tp["s_top"], tp["s_bot"]
        pt_top, pt_bot = tp["pt_top"], tp["pt_bot"]
        c1_t, c2_t = tp["c1_top"], tp["c2_top"]
        c1_b, c2_b = tp["c1_bot"], tp["c2_bot"]
        ec1, ec2 = tp["edge_ctrl_1"], tp["edge_ctrl_2"]
        p_mid = tp["p_mid"]

        turn_d = (
            f"M {st[0]:.2f},{st[1]:.2f} "
            f"C {c1_t[0]:.2f},{c1_t[1]:.2f} {c2_t[0]:.2f},{c2_t[1]:.2f} {pt_top[0]:.2f},{pt_top[1]:.2f} "
            f"C {ec1[0]:.2f},{ec1[1]:.2f} {ec2[0]:.2f},{ec2[1]:.2f} {pt_bot[0]:.2f},{pt_bot[1]:.2f} "
            f"C {c2_b[0]:.2f},{c2_b[1]:.2f} {c1_b[0]:.2f},{c1_b[1]:.2f} {sb[0]:.2f},{sb[1]:.2f} Z"
        )
        grad_id = "hana_turnPageFrontGrad" if p_mid < 0.5 else "hana_turnPageBackGrad"
        a(f'        <path d="{turn_d}" fill="url(#{grad_id})" stroke="{C["ink"]}" stroke-width="0.78" stroke-linejoin="round"/>')

        for row in range(3):
            v = 0.22 + row * 0.20
            q_s = _pt_lerp(st, sb, v)
            q_c1 = _pt_lerp(c1_t, c1_b, v)
            q_c2 = _pt_lerp(c2_t, c2_b, v)
            q_e = _pt_lerp(pt_top, pt_bot, v)
            p_in = (0.78 * q_s[0] + 0.22 * q_e[0], 0.78 * q_s[1] + 0.22 * q_e[1] - 2.0 * math.sin(math.pi * p_mid))
            p_out = (0.22 * q_s[0] + 0.78 * q_e[0], 0.22 * q_s[1] + 0.78 * q_e[1] - 2.0 * math.sin(math.pi * p_mid))
            a(
                f'        <path d="M {p_in[0]:.2f},{p_in[1]:.2f} '
                f'C {q_c1[0]:.2f},{q_c1[1]:.2f} {q_c2[0]:.2f},{q_c2[1]:.2f} {p_out[0]:.2f},{p_out[1]:.2f}" '
                f'fill="none" stroke="{C["book_text"]}" stroke-width="0.48" opacity="0.28" stroke-linecap="round"/>'
            )

    # 3. Burgundy hardcover exterior boards & convex spine (IN FRONT of inner lower turning page!)
    # Far-left burgundy cover board
    left_board_d = (
        f"M {l_top[0]:.2f},{l_top[1]:.2f} "
        f"Q {(l_top[0] + s_top[0]) * 0.5:.2f},{l_top[1] + 2.8:.2f} {s_top[0] - 2.4:.2f},{s_top[1]:.2f} "
        f"L {s_bot[0] - 2.4:.2f},{s_bot[1]:.2f} "
        f"Q {(l_bot[0] + s_bot[0]) * 0.5:.2f},{l_bot[1] + 3.8:.2f} {l_bot[0]:.2f},{l_bot[1]:.2f} Z"
    )
    a(f'        <path d="{left_board_d}" fill="url(#hana_coverLeftGrad)" stroke="{C["ink"]}" stroke-width="1.05" stroke-linejoin="round"/>')
    # Embossed gold border inset on left cover
    a(
        f'        <path d="M {l_top[0] + 2.8:.2f},{l_top[1] + 3.2:.2f} '
        f'L {s_top[0] - 5.2:.2f},{s_top[1] + 2.8:.2f} '
        f'L {s_bot[0] - 5.2:.2f},{s_bot[1] - 3.2:.2f} '
        f'L {l_bot[0] + 2.8:.2f},{l_bot[1] - 3.0:.2f} Z" '
        f'fill="none" stroke="#D8B874" stroke-width="0.72" opacity="0.58" stroke-linejoin="round"/>'
    )

    # Near-right burgundy cover board (faces light)
    right_board_d = (
        f"M {s_top[0] + 2.6:.2f},{s_top[1]:.2f} "
        f"Q {(s_top[0] + r_top[0]) * 0.5:.2f},{r_top[1] + 1.2:.2f} {r_top[0]:.2f},{r_top[1]:.2f} "
        f"L {r_bot[0]:.2f},{r_bot[1]:.2f} "
        f"Q {(s_bot[0] + r_bot[0]) * 0.5:.2f},{r_bot[1] + 1.4:.2f} {s_bot[0] + 2.6:.2f},{s_bot[1]:.2f} Z"
    )
    a(f'        <path d="{right_board_d}" fill="url(#hana_coverRightGrad)" stroke="{C["ink"]}" stroke-width="1.05" stroke-linejoin="round"/>')
    # Embossed gold border inset + centered gold diamond emblem on near cover
    a(
        f'        <path d="M {s_top[0] + 5.6:.2f},{s_top[1] + 3.0:.2f} '
        f'L {r_top[0] - 3.2:.2f},{r_top[1] + 3.0:.2f} '
        f'L {r_bot[0] - 3.2:.2f},{r_bot[1] - 3.2:.2f} '
        f'L {s_bot[0] + 5.6:.2f},{s_bot[1] - 3.0:.2f} Z" '
        f'fill="none" stroke="#D8B874" stroke-width="0.8" opacity="0.72" stroke-linejoin="round"/>'
    )
    a(
        f'        <polygon points="175.8,290.5 178.8,294.5 175.8,298.5 172.8,294.5" '
        f'fill="none" stroke="#D8B874" stroke-width="0.85" opacity="0.78"/>'
    )

    # Convex rounded spine strip + 2 pairs of embossed gold bands
    spine_d = (
        f"M {s_top[0] - 2.6:.2f},{s_top[1] - 0.3:.2f} "
        f"Q {s_top[0]:.2f},{s_top[1] + 1.2:.2f} {s_top[0] + 2.8:.2f},{s_top[1] - 0.2:.2f} "
        f"L {s_bot[0] + 2.8:.2f},{s_bot[1] + 0.5:.2f} "
        f"Q {s_bot[0]:.2f},{s_bot[1] + 2.0:.2f} {s_bot[0] - 2.6:.2f},{s_bot[1] + 0.4:.2f} Z"
    )
    a(f'        <path d="{spine_d}" fill="url(#hana_spineGrad)" stroke="{C["ink"]}" stroke-width="1.0" stroke-linejoin="round"/>')
    for t_band in (0.17, 0.23, 0.77, 0.83):
        bx = _lerp(s_top[0], s_bot[0], t_band)
        by = _lerp(s_top[1], s_bot[1], t_band)
        a(f'        <path d="M {bx - 2.3:.2f},{by:.2f} Q {bx:.2f},{by + 1.1:.2f} {bx + 2.5:.2f},{by:.2f}" fill="none" stroke="#D8B874" stroke-width="0.85" opacity="0.85"/>')

    # 4. Burgundy silk bookmark ribbon hanging gracefully from spine bottom
    rib_x0, rib_y0 = s_bot[0] + 0.2, s_bot[1] + 1.2
    rib_tip_x = rib_x0 - 2.2 + ribbon_sway
    rib_tip_y = rib_y0 + 18.5
    rib_ctrl_x = rib_x0 - 1.5 + 0.55 * ribbon_sway
    rib_ctrl_y = rib_y0 + 9.5
    a(
        f'        <path d="M {rib_x0 - 1.4:.2f},{rib_y0:.2f} '
        f'Q {rib_ctrl_x - 1.4:.2f},{rib_ctrl_y:.2f} {rib_tip_x - 1.8:.2f},{rib_tip_y:.2f} '
        f'L {rib_tip_x:.2f},{rib_tip_y - 2.5:.2f} '
        f'L {rib_tip_x + 1.8:.2f},{rib_tip_y:.2f} '
        f'Q {rib_ctrl_x + 1.4:.2f},{rib_ctrl_y:.2f} {rib_x0 + 1.4:.2f},{rib_y0:.2f} Z" '
        f'fill="{C["book_ribbon"]}" stroke="{C["book_ribbon_dark"]}" stroke-width="0.65" stroke-linejoin="round"/>'
    )

    # 5. Far-left fingers gripping exterior left cover edge
    a('        <g id="layer_far_grip">')
    for fy in (284.5, 288.2, 291.8, 295.3):
        a(
            f'          <path d="M {l_top[0] - 2.8:.2f},{fy:.2f} C {l_top[0] - 0.2:.2f},{fy - 1.4:.2f} '
            f'{l_top[0] + 3.2:.2f},{fy - 0.8:.2f} {l_top[0] + 3.8:.2f},{fy + 0.8:.2f} '
            f'C {l_top[0] + 3.0:.2f},{fy + 2.2:.2f} {l_top[0] - 0.6:.2f},{fy + 2.4:.2f} {l_top[0] - 2.8:.2f},{fy + 1.5:.2f} Z" '
            f'fill="{C["skin_lit"]}" stroke="{C["skin_ink"]}" stroke-width="0.75" stroke-linejoin="round"/>'
        )
    a('        </g>')

    a('      </g>')
    return out


def _render_far_arm_and_hand() -> list[str]:
    """Far cardigan sleeve & palm supporting left burgundy book cover from behind."""
    out: list[str] = []
    a = out.append
    a('      <g id="layer_arm_far">')

    far_sleeve_d = (
        "M 177,188 C 168,195 162,212 158,236 "
        "C 155,256 149,274 143,292 L 153,296 "
        "C 160,280 166,262 171,246 C 174,228 176,208 178,192 Z"
    )
    a(f'        <path d="{far_sleeve_d}" fill="{C["card_base"]}"/>')
    a(
        f'        <path d="M 170,196 C 164,218 158,248 149,286 L 144,292 '
        f'C 150,266 157,232 165,202 Z" fill="{C["card_lit"]}" opacity="0.72"/>'
    )
    a(
        f'        <path d="M 172,212 L 177,208 L 165,270 L 153,294 L 148,292 '
        f'C 157,266 165,238 172,212 Z" fill="{C["card_shad"]}"/>'
    )
    a(f'        <path d="M 143,289 L 154,293 L 152,299 L 141,295 Z" fill="{C["card_rib"]}" stroke="{C["ink"]}" stroke-width="0.9" stroke-linejoin="round"/>')
    a(f'        <path d="M 142,294 L 151,297 L 150,299 L 141,296 Z" fill="{C["top_lit"]}" stroke="{C["ink"]}" stroke-width="0.6"/>')
    a(f'        <path d="{far_sleeve_d}" fill="none" stroke="{C["ink"]}" stroke-width="1.15" stroke-linejoin="round"/>')

    # Palm tucking cleanly behind far-left cover board (133, 294)
    far_hand_d = (
        "M 142,295 L 150,298 C 149,303 145,307 140,308 "
        "C 135,308 132,304 132,299 C 132,295 136,294 142,295 Z"
    )
    a(f'        <path d="{far_hand_d}" fill="{C["skin_lit"]}" stroke="{C["skin_ink"]}" stroke-width="0.95" stroke-linejoin="round"/>')
    a('      </g>')
    return out


def _render_near_arm_and_hand(turn_phase: float, page_p: float) -> list[str]:
    """
    Near cardigan sleeve & articulated near hand.
    At rest (turn_phase == 0), supports the right exterior burgundy cover edge (~196, 305).
    During page turn (6.1s .. 7.8s), lifts over the top-right rim (~196, 272) to pinch & guide
    the arching cream page across to the left rim before smoothly returning to rest.
    """
    out: list[str] = []
    a = out.append
    a('      <g id="layer_arm_near">')

    rest_wrist = (197.0, 305.5)
    rest_elbow = (232.0, 274.0)

    if turn_phase <= 0.001:
        wrist = rest_wrist
        elbow = rest_elbow
        hand_rot = 0.0
        pinch = 0.0
    else:
        tp = _turning_page_state(page_p)
        corner_pt = tp["pt_top"]

        if turn_phase < 0.24:
            k = _smootherstep(turn_phase / 0.24)
            target = (198.5, 273.5)
            wrist = (
                _lerp(rest_wrist[0], target[0], k) + 4.5 * math.sin(math.pi * k),
                _lerp(rest_wrist[1], target[1], k),
            )
            elbow = (_lerp(rest_elbow[0], 235.0, k), _lerp(rest_elbow[1], 264.0, k))
            hand_rot = _lerp(0.0, 24.0, k)
            pinch = k
        elif turn_phase < 0.76:
            k = (turn_phase - 0.24) / 0.52
            release = _smootherstep(_clamp((k - 0.58) / 0.42))
            follow_x = corner_pt[0] + 4.5
            follow_y = corner_pt[1] + 4.5
            hover_x = _lerp(follow_x, 183.0, release)
            hover_y = _lerp(follow_y, 286.0, release)
            wrist = (hover_x, hover_y)
            elbow = (
                _lerp(235.0, 231.0, _smootherstep(k)),
                _lerp(264.0, 267.0, _smootherstep(k)),
            )
            hand_rot = _lerp(24.0, -14.0, _smootherstep(k)) * (1.0 - 0.5 * release)
            pinch = 1.0 - release
        else:
            k = _smootherstep((turn_phase - 0.76) / 0.24)
            wrist = (
                _lerp(183.0, rest_wrist[0], k) + 3.0 * math.sin(math.pi * k),
                _lerp(286.0, rest_wrist[1], k),
            )
            elbow = (_lerp(231.0, rest_elbow[0], k), _lerp(267.0, rest_elbow[1], k))
            hand_rot = _lerp(-7.0, 0.0, k)
            pinch = 0.0

    # Build smooth near cardigan sleeve from shoulder (222, 188) -> elbow -> wrist
    ex, ey = elbow
    wx, wy = wrist
    # Unit direction from elbow to wrist (ux < 0 since wrist is left of elbow)
    dx_ew = wx - ex
    dy_ew = wy - ey
    dist_ew = max(1e-4, math.hypot(dx_ew, dy_ew))
    ux, uy = dx_ew / dist_ew, dy_ew / dist_ew
    # Screen-space perpendiculars:
    # in_dir  = (-uy,  ux) -> points UP-LEFT (inner forearm crease)
    # out_dir = ( uy, -ux) -> points DOWN-RIGHT (outer forearm silhouette)
    in_nx, in_ny = -uy, ux
    out_nx, out_ny = uy, -ux

    # Forearm half-width ~ 5.2 at wrist
    w_in_x, w_in_y = wx + in_nx * 5.0, wy + in_ny * 5.0
    w_out_x, w_out_y = wx + out_nx * 5.4, wy + out_ny * 5.4

    el_out = (ex + 4.8, ey + 3.0)
    el_in = (ex - 16.0, ey - 7.5)

    sleeve_d = (
        f"M 222,188 C 232,191 238,200 239,214 "
        f"C 241,232 {el_out[0] + 2.0:.1f},{el_out[1] - 14.0:.1f} {el_out[0]:.1f},{el_out[1]:.1f} "
        f"C {el_out[0] - 3.0:.1f},{el_out[1] + 9.0:.1f} {_lerp(el_out[0], w_out_x, 0.55):.1f},{_lerp(el_out[1] + 6.0, w_out_y, 0.55):.1f} "
        f"{w_out_x:.2f},{w_out_y:.2f} "
        f"L {w_in_x:.2f},{w_in_y:.2f} "
        f"C {_lerp(w_in_x, el_in[0], 0.45):.1f},{_lerp(w_in_y, el_in[1], 0.45):.1f} {el_in[0] + 2.0:.1f},{el_in[1] + 2.0:.1f} "
        f"{el_in[0]:.1f},{el_in[1]:.1f} "
        f"C 217,254 217,232 216,214 Z"
    )
    a(f'        <path d="{sleeve_d}" fill="{C["card_base"]}"/>')
    # Sleeve highlight along outer upper arm & outer forearm edge
    a(
        f'        <path d="M 227,190 C 234,196 238,210 238,232 '
        f'C 238,250 {el_out[0] - 1.5:.1f},{el_out[1] - 1.5:.1f} {w_out_x:.2f},{w_out_y:.2f} '
        f'L {wx + out_nx * 1.1:.2f},{wy + out_ny * 1.1:.2f} '
        f'C {ex - 4.0:.1f},{ey - 3.0:.1f} 228,252 226,205 Z" '
        f'fill="{C["card_lit"]}" opacity="0.78"/>'
    )
    # Sleeve inner crease shade
    a(
        f'        <path d="M 216,220 L {el_in[0]:.1f},{el_in[1]:.1f} '
        f'L {w_in_x:.2f},{w_in_y:.2f} L {wx + in_nx * 0.8:.2f},{wy + in_ny * 0.8:.2f} '
        f'C {ex - 7.0:.1f},{ey - 1.0:.1f} 222,258 217,218 Z" '
        f'fill="{C["card_shad"]}"/>'
    )
    # Elbow fabric folds
    a(
        f'        <path d="M {ex - 13:.1f},{ey - 4:.1f} C {ex - 9:.1f},{ey - 1:.1f} {ex - 4:.1f},{ey:.1f} {ex:.1f},{ey - 2:.1f}" '
        f'fill="none" stroke="{C["card_deep"]}" stroke-width="0.8" opacity="0.65" stroke-linecap="round"/>'
    )
    # Ribbed cuff + cream inner sleeve edge
    cuff_back_in = (w_in_x - ux * 5.2, w_in_y - uy * 5.2)
    cuff_back_out = (w_out_x - ux * 5.2, w_out_y - uy * 5.2)
    a(
        f'        <path d="M {cuff_back_in[0]:.2f},{cuff_back_in[1]:.2f} '
        f'L {w_in_x:.2f},{w_in_y:.2f} L {w_out_x:.2f},{w_out_y:.2f} '
        f'L {cuff_back_out[0]:.2f},{cuff_back_out[1]:.2f} Z" '
        f'fill="{C["card_rib"]}" stroke="{C["ink"]}" stroke-width="0.9" stroke-linejoin="round"/>'
    )
    a(
        f'        <path d="M {w_in_x:.2f},{w_in_y:.2f} L {w_in_x + ux * 1.8:.2f},{w_in_y + uy * 1.8:.2f} '
        f'L {w_out_x + ux * 1.8:.2f},{w_out_y + uy * 1.8:.2f} L {w_out_x:.2f},{w_out_y:.2f} Z" '
        f'fill="{C["top_lit"]}" stroke="{C["ink"]}" stroke-width="0.6"/>'
    )
    a(f'        <path d="{sleeve_d}" fill="none" stroke="{C["ink"]}" stroke-width="1.15" stroke-linejoin="round"/>')

    # Near hand rotated gracefully at wrist
    hand_cx, hand_cy = wx + ux * 1.5, wy + uy * 1.5
    a(f'        <g transform="translate({hand_cx:.2f}, {hand_cy:.2f}) rotate({hand_rot:.2f})">')
    if pinch < 0.35:
        # Resting hand supporting right edge of book
        hand_d = (
            "M 0.0,-4.5 C -4.0,-5.0 -8.5,-3.2 -10.5,0.2 "
            "C -11.5,2.4 -10.0,4.8 -6.5,5.5 "
            "C -3.0,6.2 1.0,5.2 2.2,2.5 C 3.0,0.5 2.0,-3.5 0.0,-4.5 Z"
        )
        a(f'          <path d="{hand_d}" fill="{C["skin_lit"]}"/>')
        a(f'          <path d="M -9.5,2.0 C -6.5,3.5 -2.0,3.8 1.8,2.2 L 1.2,4.8 C -3.0,6.0 -7.5,5.2 -9.5,2.0 Z" fill="{C["skin_shad"]}" opacity="0.75"/>')
        a(f'          <path d="M -7.5,0.5 C -5.0,0.5 -2.8,0.2 -1.2,-0.5 M -6.8,2.8 C -4.5,2.8 -2.5,2.4 -1.0,1.6" fill="none" stroke="{C["skin_ink"]}" stroke-width="0.65" stroke-linecap="round"/>')
        a(f'          <path d="{hand_d}" fill="none" stroke="{C["skin_ink"]}" stroke-width="0.95" stroke-linejoin="round"/>')
    else:
        # Delicate pinching / page-turning hand pose
        pinch_hand_d = (
            "M 1.0,-4.0 C -3.5,-6.2 -9.0,-5.5 -12.2,-2.5 "
            "C -13.5,-1.2 -12.6,0.6 -10.0,0.4 "
            "C -11.4,1.8 -10.4,3.8 -7.2,3.8 "
            "C -4.2,4.8 -0.8,4.2 1.8,2.0 C 3.0,0.6 2.6,-2.5 1.0,-4.0 Z"
        )
        a(f'          <path d="{pinch_hand_d}" fill="{C["skin_lit"]}"/>')
        a(f'          <path d="M -9.8,0.5 C -6.5,1.8 -2.2,2.2 1.4,0.8 L 1.0,3.2 C -3.0,4.5 -7.5,3.8 -9.8,0.5 Z" fill="{C["skin_shad"]}" opacity="0.75"/>')
        a(f'          <path d="M -10.0,0.4 C -7.0,-0.4 -4.5,-1.2 -2.5,-2.0 M -7.2,3.8 C -4.5,2.8 -2.5,1.8 -1.0,0.8" fill="none" stroke="{C["skin_ink"]}" stroke-width="0.65" stroke-linecap="round"/>')
        a(f'          <path d="{pinch_hand_d}" fill="none" stroke="{C["skin_ink"]}" stroke-width="0.95" stroke-linejoin="round"/>')
    a('        </g>')

    a('      </g>')
    return out


# ----------------------------------------------------------------------
# Public Export 2: render_hana(t, motion, duration=10.0) -> str
# ----------------------------------------------------------------------
def render_hana(t: float, motion: dict | None = None, duration: float = 10.0) -> str:
    """
    Render animated 2.5D Hana seated on the commuter train bench reading a hardcover book.
    Transforms local 400x600 coordinates via translate(430, 128) scale(1.06).
    """
    motion = motion or {}
    dur = duration if duration > 0.0 else 10.0
    u = (t % dur) / dur
    tau = u * 10.0  # Canonical 10s performance timeline

    bump_y = float(motion.get("bump_y", 0.0))
    sway_x = float(motion.get("sway_x", 0.0))

    # 1. Torso/Body micro-motion: 3 smooth breath cycles per 10s (±1.2 local px) + train motion
    breath = math.sin(2.0 * math.pi * 3.0 * u)
    breath_y = -1.2 * breath
    body_dx = 0.55 * sway_x
    body_dy = breath_y + 0.65 * bump_y
    hip_dy = 0.22 * bump_y

    # 2. Head tilt rig (pivot = (198, 174)):
    #    -6.2 deg reading (0..3.2s & 6.0..10.0s) -> +4.2 deg sunlit window glance (3.2..6.0s)
    glance_env = _window_pulse(tau, 3.2, 4.0, 5.2, 6.08)
    head_bump_lag = 0.35 * bump_y + 0.22 * math.sin(2.0 * math.pi * 2.0 * u - 0.4)
    head_angle = _lerp(-6.2, 4.2, glance_env) + head_bump_lag

    # 3. Secondary hair sway (±1.6 deg around head crown/neck top)
    hair_sway_back = _clamp(
        1.15 * math.sin(2.0 * math.pi * 2.0 * u - 0.85) + 0.35 * sway_x - 0.12 * head_bump_lag,
        -1.6,
        1.6,
    )
    hair_sway_front = _clamp(0.65 * hair_sway_back, -1.1, 1.1)

    # 4. Eye iris scan & crisp 0.22s anime blinks (t = 1.85s, 4.35s, 8.85s)
    read_scan_x = 0.32 * math.sin(2.0 * math.pi * 4.0 * u)
    read_scan_y = 0.14 * math.sin(2.0 * math.pi * 2.0 * u)
    eye_dx = _lerp(-1.0 + read_scan_x, -1.8, glance_env)
    eye_dy = _lerp(1.5 + read_scan_y, -0.4, glance_env)
    blink = _blink_amount(tau, centers=(1.85, 4.35, 8.85), half_dur=0.11)

    # 5. Mouth smile softens/widens slightly during sunlit window glance (3.6..5.6s)
    mouth_env = _window_pulse(tau, 3.55, 4.15, 5.15, 5.75)

    # 6. Page turn arc (6.1s .. 7.8s)
    if 6.1 < tau < 7.8:
        turn_phase = (tau - 6.1) / (7.8 - 6.1)
        # Page itself peels across during 0.22..0.80 of hand arc
        page_p = _smootherstep(_clamp((turn_phase - 0.22) / 0.58))
    else:
        turn_phase = 0.0
        page_p = 0.0

    # 7. Silk bookmark ribbon gentle periodic sway
    ribbon_sway = 1.45 * math.sin(2.0 * math.pi * 2.0 * u - 0.5) + 0.45 * sway_x

    p: list[str] = []
    a = p.append

    a('  <g id="hana_root" transform="translate(430, 128) scale(1.06)">')

    # ------------------------------------------------------------------
    # 1. Grounded contact shadows on bench cushion (y~344..364) & floor (y~531..541)
    # ------------------------------------------------------------------
    a('    <g id="hana_contact_shadows">')
    a(f'      <ellipse cx="198" cy="355" rx="50" ry="11.0" fill="url(#hana_contactShadowGrad)" opacity="0.92"/>')
    a(f'      <ellipse cx="234" cy="351" rx="18" ry="6.5" fill="url(#hana_contactShadowGrad)" opacity="0.65"/>')
    a(f'      <ellipse cx="135" cy="531" rx="25" ry="5.0" fill="url(#hana_contactShadowGrad)" opacity="0.95"/>')
    a(f'      <ellipse cx="161" cy="541" rx="27" ry="5.5" fill="url(#hana_contactShadowGrad)" opacity="0.98"/>')
    a('    </g>')

    # ------------------------------------------------------------------
    # 2. layer_hair_back (tracks head pivot + secondary hair sway, behind torso/cardigan)
    # ------------------------------------------------------------------
    a(f'    <g transform="translate({body_dx:.2f}, {body_dy:.2f}) rotate({head_angle:.2f} 198 174)">')
    a(f'      <g id="layer_hair_back" transform="rotate({hair_sway_back:.2f} 199 106)">')
    a(f'        <path d="{BACK_HAIR_D}" fill="{C["hair_shad"]}"/>')
    a('        <g clip-path="url(#hana_clipBackHair)">')
    a(f'          <path d="M 164,125 L 182,125 L 184,210 L 164,210 Z" fill="{C["hair_mid"]}" opacity="0.55"/>')
    a(f'          <path d="M 220,115 C 234,132 238,162 242,206 L 222,210 L 212,126 Z" fill="{C["hair_mid"]}" opacity="0.6"/>')
    a(f'          <path d="M 174,154 C 192,162 214,162 230,154 L 234,212 L 172,212 Z" fill="{C["hair_deep"]}"/>')
    a(f'          <path d="M 228,158 C 233,174 236,190 238,205" fill="none" stroke="{C["hair_ink"]}" stroke-width="0.7" opacity="0.65"/>')
    a('        </g>')
    a(f'        <path d="{BACK_HAIR_D}" fill="none" stroke="{C["hair_ink"]}" stroke-width="1.15" stroke-linejoin="round"/>')
    a('      </g>')
    a('    </g>')

    # ------------------------------------------------------------------
    # 3. layer_leg_far: Planted cleanly on train floor (y=528..531)
    # ------------------------------------------------------------------
    a('    <g id="layer_leg_far">')
    far_leg_d = (
        f"M 137,{348 + hip_dy:.2f} C 145,{350 + hip_dy:.2f} 153,{352 + hip_dy:.2f} 157,{356 + hip_dy:.2f} "
        "C 157,376 154,404 152,428 C 151,439 149,448 148,454 "
        "L 135,453 C 134.5,442 135,428 135.5,412 "
        f"C 134,394 134,372 137,{348 + hip_dy:.2f} Z"
    )
    a(f'      <path d="{far_leg_d}" fill="{C["skin_lit"]}"/>')
    a(f'      <path d="M 136,{348 + hip_dy:.2f} L 158,{355 + hip_dy:.2f} L 157,372 C 149,370 140,368 135,365 Z" fill="{C["skin_shad"]}"/>')
    a(f'      <path d="M 149,362 C 152,382 150,418 145,454 L 149,454 C 153,424 157,386 157,356 Z" fill="{C["skin_shad"]}" opacity="0.75"/>')
    a(f'      <path d="M 140,357 C 142,360 144,361 146,360" fill="none" stroke="{C["skin_ink"]}" stroke-width="0.65" opacity="0.55" stroke-linecap="round"/>')
    a(f'      <path d="{far_leg_d}" fill="none" stroke="{C["skin_ink"]}" stroke-width="1.05" stroke-linejoin="round"/>')

    far_sock_d = (
        "M 134.5,448 C 139,451 144.5,451 149,448 "
        "C 149.5,468 150,486 150,502 C 145,505 138,505 133.5,502 "
        "C 134,484 134.5,466 134.5,448 Z"
    )
    a(f'      <path d="{far_sock_d}" fill="{C["sock_lit"]}"/>')
    a(f'      <path d="M 144,450 L 149,448 L 150,502 L 143,504 C 144.5,486 144.5,466 144,450 Z" fill="{C["sock_shad"]}"/>')
    a(f'      <path d="M 134.5,451.5 C 139,453.5 144.5,453.5 149,451.5" fill="none" stroke="{C["sock_shad"]}" stroke-width="1.0"/>')
    a(f'      <path d="M 138,449 L 138,454 M 141.5,449.5 L 141.5,454.5 M 145,449.5 L 145,454.5" fill="none" stroke="{C["ink"]}" stroke-width="0.45" opacity="0.35"/>')
    a(f'      <path d="{far_sock_d}" fill="none" stroke="{C["ink"]}" stroke-width="1.0" stroke-linejoin="round"/>')

    a(f'      <path d="{FAR_SHOE_D}" fill="{C["shoe_lit"]}"/>')
    a('      <g clip-path="url(#hana_clipFarShoe)">')
    a(f'        <path d="M 143,500 L 156,500 L 156,530 L 138,530 C 142,520 144,510 143,500 Z" fill="{C["shoe_shad"]}"/>')
    a(f'        <path d="M 148,502 L 156,501 L 156,520 L 147,520 C 149,514 149,508 148,502 Z" fill="{C["shoe_navy_dark"]}"/>')
    a(f'        <path d="M 127,520 C 135,519 143,515 149,509 L 150,513.5 C 144,519.5 136,523.5 126,524.5 Z" fill="{C["shoe_navy"]}"/>')
    a(f'        <path d="M 114,524 C 118,521 122,521 125,524" fill="none" stroke="{C["shoe_shad"]}" stroke-width="0.85"/>')
    a(f'        <path d="M 111,525 C 122,528 140,528 156,524 L 156,528.5 C 140,531 122,531 111,528.5 Z" fill="{C["midsole"]}"/>')
    a(f'        <path d="M 111,528 C 122,530 140,530 156,527.5 L 156,533 L 111,533 Z" fill="{C["outsole"]}"/>')
    a(f'        <path d="M 112,525 C 123,528 140,528 155,524.5" fill="none" stroke="{C["ink"]}" stroke-width="0.65" opacity="0.65"/>')
    a('      </g>')
    a(f'      <path d="M 126,514 L 131,515 M 128.5,511 L 133.5,512 M 131,508 L 136,509" fill="none" stroke="{C["white"]}" stroke-width="1.3" stroke-linecap="round"/>')
    a(f'      <path d="M 126,514 L 131,515 M 128.5,511 L 133.5,512 M 131,508 L 136,509" fill="none" stroke="{C["ink"]}" stroke-width="0.4" stroke-linecap="round" opacity="0.48"/>')
    a(f'      <path d="{FAR_SHOE_D}" fill="none" stroke="{C["ink"]}" stroke-width="1.15" stroke-linejoin="round"/>')
    a('    </g>')

    # ------------------------------------------------------------------
    # 4. layer_leg_near: Planted cleanly on train floor (y=537..541)
    # ------------------------------------------------------------------
    a('    <g id="layer_leg_near">')
    near_leg_d = (
        f"M 161,{357 + hip_dy:.2f} C 170,{355 + hip_dy:.2f} 180,{354 + hip_dy:.2f} 185,{361 + hip_dy:.2f} "
        "C 186,382 183,410 180,434 C 179,444 177,454 176,460 "
        "L 162,459 C 161.5,448 162,434 162.5,418 "
        f"C 161,398 160,376 161,{357 + hip_dy:.2f} Z"
    )
    a(f'      <path d="{near_leg_d}" fill="{C["skin_lit"]}"/>')
    a(f'      <path d="M 160,{357 + hip_dy:.2f} L 185,{361 + hip_dy:.2f} L 185,377 C 176,377 167,374 160,370 Z" fill="{C["skin_shad"]}"/>')
    a(f'      <path d="M 176,368 C 179,390 176,424 171,460 L 176,460 C 180,428 186,390 185,361 Z" fill="{C["skin_shad"]}" opacity="0.78"/>')
    a(f'      <path d="M 166,363 C 168,366 171,367 174,366" fill="none" stroke="{C["skin_ink"]}" stroke-width="0.7" opacity="0.6" stroke-linecap="round"/>')
    a(f'      <path d="{near_leg_d}" fill="none" stroke="{C["skin_ink"]}" stroke-width="1.05" stroke-linejoin="round"/>')

    near_sock_d = (
        "M 161.5,455 C 166,458 172,458 177,455 "
        "C 177.5,474 178,494 178,510 C 172,513 165,513 160.5,510 "
        "C 161,492 161.5,474 161.5,455 Z"
    )
    a(f'      <path d="{near_sock_d}" fill="{C["sock_lit"]}"/>')
    a(f'      <path d="M 171.5,457 L 177,455 L 178,510 L 170.5,512 C 172,494 172,474 171.5,457 Z" fill="{C["sock_shad"]}"/>')
    a(f'      <path d="M 161.5,458.5 C 166,460.5 172,460.5 177,458.5" fill="none" stroke="{C["sock_shad"]}" stroke-width="1.05"/>')
    a(f'      <path d="M 165,456 L 165,461 M 169,456.5 L 169,461.5 M 173,456.5 L 173,461.5" fill="none" stroke="{C["ink"]}" stroke-width="0.45" opacity="0.35"/>')
    a(f'      <path d="{near_sock_d}" fill="none" stroke="{C["ink"]}" stroke-width="1.05" stroke-linejoin="round"/>')

    a(f'      <path d="{NEAR_SHOE_D}" fill="{C["shoe_lit"]}"/>')
    a('      <g clip-path="url(#hana_clipNearShoe)">')
    a(f'        <path d="M 171,508 L 185,507 L 185,539 L 164,539 C 169,529 172,518 171,508 Z" fill="{C["shoe_shad"]}"/>')
    a(f'        <path d="M 176,510 L 185,509 L 185,529 L 175,529 C 177,522 177,516 176,510 Z" fill="{C["shoe_navy_dark"]}"/>')
    a(f'        <path d="M 153,529 C 162,527 171,523 177,516 L 178,521 C 172,527 163,532 152,533.5 Z" fill="{C["shoe_navy"]}"/>')
    a(f'        <path d="M 140,534 C 144,531 149,531 152,534" fill="none" stroke="{C["shoe_shad"]}" stroke-width="0.9"/>')
    a(f'        <path d="M 136,535 C 149,538 168,538 185,533.5 L 185,538.5 C 168,541.5 149,541.5 136,538.5 Z" fill="{C["midsole"]}"/>')
    a(f'        <path d="M 136,538 C 149,540.5 168,540.5 185,537.5 L 185,543 L 136,543 Z" fill="{C["outsole"]}"/>')
    a(f'        <path d="M 137,535 C 150,538 168,538 184,534" fill="none" stroke="{C["ink"]}" stroke-width="0.7" opacity="0.65"/>')
    a('      </g>')
    a(f'      <path d="M 152,522 L 158,523 M 154.5,519 L 160.5,520 M 157,516 L 163,517" fill="none" stroke="{C["white"]}" stroke-width="1.35" stroke-linecap="round"/>')
    a(f'      <path d="M 152,522 L 158,523 M 154.5,519 L 160.5,520 M 157,516 L 163,517" fill="none" stroke="{C["ink"]}" stroke-width="0.45" stroke-linecap="round" opacity="0.48"/>')
    a(f'      <path d="{NEAR_SHOE_D}" fill="none" stroke="{C["ink"]}" stroke-width="1.15" stroke-linejoin="round"/>')
    a('    </g>')

    # ------------------------------------------------------------------
    # 5. layer_skirt: Belted khaki-camel A-line skirt resting on bench cushion
    # ------------------------------------------------------------------
    a(f'    <g id="layer_skirt" transform="translate({0.25 * body_dx:.2f}, {hip_dy:.2f})">')
    a(f'      <path d="{SKIRT_D}" fill="{C["skirt_base"]}"/>')
    a('      <g clip-path="url(#hana_clipSkirt)">')
    a(f'        <path d="M 176,288 C 165,305 153,322 142,334 C 138,339 139,346 144,349 C 155,343 170,326 183,304 Z" fill="{C["skirt_lit"]}"/>')
    a(f'        <path d="M 193,290 C 183,310 171,329 159,343 C 155,348 158,354 166,356 C 179,352 198,334 215,304 Z" fill="{C["skirt_lit"]}"/>')
    a(f'        <path d="M 178,282 C 186,292 188,306 178,320 C 168,334 159,345 155,360 L 160,362 C 168,348 180,331 191,314 C 196,304 194,292 186,282 Z" fill="{C["skirt_shad"]}" opacity="0.74"/>')
    a(f'        <path d="M 136,348 C 146,354 160,355 175,352 C 196,348 218,342 244,332 L 245,373 L 135,373 Z" fill="{C["skirt_shad"]}"/>')
    a(f'        <path d="M 200,304 C 218,300 232,292 238,280 L 246,364 L 196,372 C 206,352 208,326 200,304 Z" fill="{C["skirt_shad"]}" opacity="0.72"/>')
    a(f'        <path d="M 172,352 C 177,358 182,364 185,371 L 194,371 C 189,362 183,355 177,350 Z" fill="{C["skirt_deep"]}" opacity="0.85"/>')
    a(f'        <path d="M 153,350 C 156,355 157,358 156,362 L 161,362 C 161,358 159,353 157,349 Z" fill="{C["skirt_deep"]}" opacity="0.78"/>')
    a(f'        <path d="M 216,334 C 222,342 226,352 228,364 L 240,360 C 237,346 232,334 224,326 Z" fill="{C["skirt_deep"]}" opacity="0.72"/>')
    a(f'        <path d="M 176,272 C 194,276 213,275 231,269 L 233,276 C 214,282 194,283 175,278 Z" fill="{C["skirt_deep"]}" opacity="0.45"/>')
    a(f'        <path d="M 179,266 C 195,270 213,269 230,264 L 231,270.5 C 213,275.5 195,276.5 178,272.5 Z" fill="{C["belt"]}"/>')
    a(f'        <path d="M 183,296 C 173,312 163,328 153,341" fill="none" stroke="{C["ink"]}" stroke-width="0.7" opacity="0.48" stroke-linecap="round"/>')
    a(f'        <path d="M 196,304 C 186,321 176,337 165,350" fill="none" stroke="{C["ink"]}" stroke-width="0.7" opacity="0.46" stroke-linecap="round"/>')
    a(f'        <path d="M 206,346 C 210,354 212,362 213,369" fill="none" stroke="{C["ink"]}" stroke-width="0.7" opacity="0.55" stroke-linecap="round"/>')
    a(f'        <path d="M 174,353 C 176,356 176.5,359 176,362" fill="none" stroke="{C["ink"]}" stroke-width="0.75" opacity="0.65" stroke-linecap="round"/>')
    a(f'        <path d="M 139,351 C 145,357 151,357 156,356 C 161,359 168,359 174,358 C 181,365 186,367 194,366 C 210,365 225,362 238,357" fill="none" stroke="{C["skirt_deep"]}" stroke-width="0.65" opacity="0.48" stroke-dasharray="2.2 1.8"/>')
    a('      </g>')
    a(f'      <rect x="191.5" y="266.6" width="7.2" height="6.8" rx="1.2" fill="none" stroke="{C["buckle"]}" stroke-width="1.65"/>')
    a(f'      <rect x="191.5" y="266.6" width="7.2" height="6.8" rx="1.2" fill="none" stroke="{C["ink"]}" stroke-width="0.55"/>')
    a(f'      <line x1="195.1" y1="269.9" x2="198.1" y2="269.9" stroke="{C["ink"]}" stroke-width="0.8" stroke-linecap="round"/>')
    a(f'      <path d="M 179,272.2 C 195,276.2 213,275.2 230,270.2" fill="none" stroke="{C["ink"]}" stroke-width="0.8"/>')
    a(f'      <path d="{SKIRT_D}" fill="none" stroke="{C["ink"]}" stroke-width="1.15" stroke-linejoin="round"/>')
    a('    </g>')

    # ------------------------------------------------------------------
    # 6. Upper Body Group (breathing + train sway/bump)
    # ------------------------------------------------------------------
    a(f'    <g id="hana_upper_body" transform="translate({body_dx:.2f}, {body_dy:.2f})">')

    # layer_torso: Cream crewneck top
    a('      <g id="layer_torso">')
    a(f'        <path d="{TORSO_D}" fill="{C["top_lit"]}"/>')
    a('        <g clip-path="url(#hana_clipTorso)">')
    a(f'          <path d="M 183,186 L 191,186 L 189,276 L 178,276 Z" fill="{C["top_shad"]}" opacity="0.58"/>')
    a(f'          <path d="M 203,184 L 228,186 L 228,276 L 201,276 C 205,248 206,216 203,184 Z" fill="{C["top_shad"]}" opacity="0.68"/>')
    a(f'          <path d="M 186,225 C 194,230 204,230 212,224 L 212,231 C 204,236 194,236 186,231 Z" fill="{C["top_shad"]}" opacity="0.78"/>')
    a(f'          <path d="M 185,183 C 192,193 204,193 211,182 L 212,187 C 204,197 192,197 184,188 Z" fill="{C["top_shad"]}" stroke="{C["ink"]}" stroke-width="0.75"/>')
    a('        </g>')
    a(f'        <path d="M 186,184 C 192,191 204,191 210,183" fill="none" stroke="{C["ink"]}" stroke-width="1.05" stroke-linecap="round"/>')
    a('      </g>')

    # layer_arm_far: Far sleeve & hand cradling book
    p.extend(_render_far_arm_and_hand())

    # layer_cardigan: Open slate-navy cardigan + rib trim + pockets + 3 buttons
    a('      <g id="layer_cardigan">')
    a(f'        <path d="{CARD_LEFT_D}" fill="{C["card_base"]}"/>')
    a('        <g clip-path="url(#hana_clipCardLeft)">')
    a(f'          <path d="M 171,186 L 179,186 L 179,298 L 170,298 Z" fill="{C["card_lit"]}"/>')
    a(f'          <path d="M 184,184 L 193,184 L 193,298 L 184,298 Z" fill="{C["card_rib"]}"/>')
    a(f'          <path d="M 171,287 L 193,290 L 193,299 L 171,299 Z" fill="{C["card_rib"]}"/>')
    a('        </g>')
    a(f'        <line x1="184.5" y1="186" x2="186.0" y2="296" stroke="{C["card_deep"]}" stroke-width="0.7" opacity="0.55"/>')
    a(f'        <path d="M 172,287 L 191,290" fill="none" stroke="{C["card_deep"]}" stroke-width="0.75" opacity="0.65"/>')
    a(f'        <path d="M 173,262 L 183,264 L 183,280 C 179,281 175,280 172.5,278 Z" fill="{C["card_base"]}" stroke="{C["ink"]}" stroke-width="0.85" stroke-linejoin="round"/>')
    a(f'        <path d="M 173,262 L 183,264 L 183,267.2 L 173,265.2 Z" fill="{C["card_rib"]}" stroke="{C["ink"]}" stroke-width="0.65"/>')
    a(f'        <path d="{CARD_LEFT_D}" fill="none" stroke="{C["ink"]}" stroke-width="1.15" stroke-linejoin="round"/>')

    for bx, by in [(187.5, 215.0), (188.0, 234.0), (188.5, 253.0)]:
        a(f'        <circle cx="{bx}" cy="{by}" r="2.2" fill="{C["button"]}" stroke="{C["ink"]}" stroke-width="0.75"/>')
        a(f'        <circle cx="{bx - 0.5}" cy="{by - 0.5}" r="0.5" fill="{C["ink"]}" opacity="0.45"/>')
        a(f'        <circle cx="{bx + 0.5}" cy="{by + 0.5}" r="0.5" fill="{C["ink"]}" opacity="0.45"/>')

    a(f'        <path d="{CARD_RIGHT_D}" fill="{C["card_base"]}"/>')
    a('        <g clip-path="url(#hana_clipCardRight)">')
    a(f'          <path d="M 206,182 L 214,183 L 207,306 L 198,306 Z" fill="{C["card_rib"]}"/>')
    a(f'          <path d="M 224,192 C 234,212 238,248 246,296 C 252,320 254,340 248,354 L 222,354 C 221,334 222,308 225,274 C 227,244 226,214 224,192 Z" fill="{C["card_shad"]}"/>')
    a(f'          <path d="M 235,294 C 244,312 250,330 248,352 L 228,354 C 227,336 230,314 235,294 Z" fill="{C["card_deep"]}" opacity="0.68"/>')
    a(f'          <path d="M 214,328 C 224,340 236,346 252,340 L 252,355 L 214,355 Z" fill="{C["card_rib"]}"/>')
    a('        </g>')
    a(f'        <path d="M 212,190 C 207,218 205,250 206,282 C 207,298 212,314 220,332" fill="none" stroke="{C["card_deep"]}" stroke-width="0.7" opacity="0.6"/>')
    a(f'        <path d="M 218,334 C 227,344 238,347 250,341" fill="none" stroke="{C["card_deep"]}" stroke-width="0.75" opacity="0.65"/>')
    a(f'        <path d="M 213,300 L 227,299 L 229,315 C 225,317 218,317 214,315 Z" fill="{C["card_base"]}" stroke="{C["ink"]}" stroke-width="0.85" stroke-linejoin="round"/>')
    a(f'        <path d="M 213,300 L 227,299 L 227.4,302.5 L 213.4,303.5 Z" fill="{C["card_rib"]}" stroke="{C["ink"]}" stroke-width="0.65"/>')
    a(f'        <path d="M 231,298 C 235,314 238,328 237,342" fill="none" stroke="{C["ink"]}" stroke-width="0.75" opacity="0.65" stroke-linecap="round"/>')
    a(f'        <path d="{CARD_RIGHT_D}" fill="none" stroke="{C["ink"]}" stroke-width="1.15" stroke-linejoin="round"/>')
    a('      </g>')

    # layer_neck
    a('      <g id="layer_neck">')
    a(f'        <path d="M 192,162 L 209,159 L 210,185 C 203,191 192,191 187,185 Z" fill="{C["skin_lit"]}"/>')
    a(f'        <path d="M 191,162 L 209,159 L 209.5,172 C 203,177 195,178 190,174 Z" fill="{C["skin_shad"]}"/>')
    a(f'        <path d="M 191.5,165 L 189.5,184 M 208.5,161 L 209.5,183" fill="none" stroke="{C["skin_ink"]}" stroke-width="1.05" stroke-linecap="round"/>')
    a(f'        <path d="M 188,181.5 C 192,183.5 195,184 197.5,183.5 M 201.5,183.5 C 204.5,183.8 207.5,182.8 210,181" fill="none" stroke="{C["skin_ink"]}" stroke-width="0.65" opacity="0.55" stroke-linecap="round"/>')
    a('      </g>')

    # ------------------------------------------------------------------
    # 7. Head Rig (pivot = (198, 174)): head, ear, animated eyes, mouth, front hair + hairpin
    # ------------------------------------------------------------------
    a(f'      <g id="hana_head_rig" transform="rotate({head_angle:.2f} 198 174)">')

    # layer_head
    a('        <g id="layer_head">')
    a(f'          <path d="{FACE_D}" fill="{C["skin_lit"]}"/>')
    a('          <g clip-path="url(#hana_clipFace)">')
    a(f'            <path d="M 173,106 L 228,106 L 228,137 C 221,134 214,133 208,137 C 202,131 194,131 188,136 C 182,133 177,134 173,137 Z" fill="{C["skin_shad"]}" opacity="0.58"/>')
    a(f'            <path d="M 216,126 L 228,126 L 226,160 L 206,168 C 215,159 217,145 216,126 Z" fill="{C["skin_shad"]}" opacity="0.46"/>')
    a('            <ellipse cx="181.5" cy="147.2" rx="6.0" ry="2.9" fill="url(#hana_blushGrad)"/>')
    a('            <ellipse cx="211.5" cy="146.8" rx="7.0" ry="3.1" fill="url(#hana_blushGrad)"/>')
    a('          </g>')
    a(f'          <path d="M 175.5,127 C 174.0,137 174.0,145 176.5,151.5 C 179.5,159.5 186.5,165.6 194.5,166.0 C 203.5,165.8 215.0,160.5 221.0,152.0 C 223.8,147.2 225.2,141.5 225.2,134" fill="none" stroke="{C["skin_ink"]}" stroke-width="1.15" stroke-linecap="round"/>')
    a('        </g>')

    # layer_ears
    near_ear_d = "M 223.0,135.8 C 227.2,134.8 230.0,138.2 229.4,143.6 C 228.8,148.8 225.4,152.5 221.6,151.8 Z"
    a('        <g id="layer_ears">')
    a(f'          <path d="{near_ear_d}" fill="{C["skin_lit"]}"/>')
    a(f'          <path d="M 223.2,138.5 C 226.0,138.0 228.0,140.2 227.4,143.8 C 226.8,147.4 224.6,149.6 222.4,149.5 Z" fill="{C["skin_shad"]}" opacity="0.78"/>')
    a(f'          <path d="M 224.2,140.2 C 226.0,140.2 226.8,142.0 226.0,144.5 M 224.0,144.4 C 225.0,145.2 225.0,146.8 223.8,147.8" fill="none" stroke="{C["skin_ink"]}" stroke-width="0.7" stroke-linecap="round"/>')
    a(f'          <path d="{near_ear_d}" fill="none" stroke="{C["skin_ink"]}" stroke-width="1.0" stroke-linejoin="round"/>')
    a('        </g>')

    # layer_eyes
    p.extend(_render_eyes(eye_dx, eye_dy, blink))

    # layer_mouth_nose: Delicate nose & gentle smile softening during window glance
    m_x0 = _lerp(191.2, 190.5, mouth_env)
    m_x1 = _lerp(198.8, 199.5, mouth_env)
    m_y0 = _lerp(156.4, 156.1, mouth_env)
    m_ctrl_y = _lerp(158.2, 158.6, mouth_env)
    a('        <g id="layer_mouth_nose">')
    a(f'          <path d="M 190.6,148.2 L 189.8,149.5 L 190.8,149.8" fill="none" stroke="{C["skin_ink"]}" stroke-width="0.8" stroke-linecap="round" stroke-linejoin="round"/>')
    a(f'          <path d="M {m_x0:.2f},{m_y0:.2f} C 193.5,{m_ctrl_y:.2f} 196.7,{m_ctrl_y:.2f} {m_x1:.2f},{m_y0:.2f}" fill="none" stroke="{C["skin_ink"]}" stroke-width="0.9" stroke-linecap="round"/>')
    a(f'          <path d="M 194.0,159.6 C 194.9,159.9 195.8,159.9 196.5,159.6" fill="none" stroke="{C["skin_shad"]}" stroke-width="0.7" stroke-linecap="round"/>')
    a('        </g>')

    # layer_hair_front (subtle delayed hair sway around crown (199, 98))
    a(f'        <g id="layer_hair_front" transform="rotate({hair_sway_front:.2f} 199 98)">')
    a(f'          <path d="{FRONT_HAIR_D}" fill="{C["hair_lit"]}"/>')
    a('          <g clip-path="url(#hana_clipFrontHair)">')
    a(f'            <path d="M 164,120 C 178,125 196,127 214,126 C 224,125 232,121 237,116 L 237,186 L 164,186 Z" fill="{C["hair_mid"]}" opacity="0.52"/>')
    a(f'            <path d="M 164,136 C 171,150 175,166 181,185 L 163,186 Z" fill="{C["hair_shad"]}"/>')
    a(f'            <path d="M 215,134 C 223,134 229,131 235,126 L 235,186 L 209,186 C 215,172 218,154 215,134 Z" fill="{C["hair_shad"]}"/>')
    a(f'            <path d="M 222,135 C 228,142 230,154 226,186 L 210,186 C 216,170 220,152 222,135 Z" fill="{C["hair_deep"]}" opacity="0.45"/>')
    a(f'            <path d="M 174,112 C 186,103 204,102 220,109 C 226,112 230,116 232,120 C 224,116 213,113 200,113 C 188,113 179,115 172,119 Z" fill="{C["hair_hi"]}" opacity="0.88"/>')
    a(f'            <path d="M 180,110 L 186,108 L 183,120 L 178,121 Z" fill="{C["hair_hi"]}" opacity="0.75"/>')
    a(f'            <path d="M 195,105 L 201,105 L 199,121 L 194,121 Z" fill="{C["hair_hi"]}" opacity="0.82"/>')
    a(f'            <path d="M 210,109 L 216,112 L 213,121 L 208,119 Z" fill="{C["hair_hi"]}" opacity="0.72"/>')
    a('          </g>')

    strand_lines = [
        "M 200,102 C 199,112 202,123 207.5,133.5 C 203,130.5 200,125.5 200,119",
        "M 199,102 C 193,109 190.5,117 190,121.5",
        "M 196,102 C 189,112 185.5,124 183.5,134.5",
        "M 185,104 C 180,113 177.5,123 176.5,134",
        "M 175,111 C 170.5,124 170,142 172.5,162 C 174,171 176,178 178.0,183",
        "M 210,103 C 216,113 220,124 220.5,135.5",
        "M 217,107 C 222,121 223,140 219.5,158 C 217,167 214.5,173 212.5,176",
        "M 224,112 C 229,127 229,146 225,163",
    ]
    for d in strand_lines:
        a(f'          <path d="{d}" fill="none" stroke="{C["hair_ink"]}" stroke-width="0.9" stroke-linecap="round"/>')

    a(f'          <path d="{FRONT_HAIR_D}" fill="none" stroke="{C["hair_ink"]}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>')

    # Gold-cream hairpin clip on viewer-right forehead
    a('          <g transform="rotate(14 216.5 119.5)">')
    a(f'            <rect x="210.5" y="117.5" width="12.0" height="3.2" rx="1.4" fill="{C["pin_lit"]}" stroke="{C["hair_ink"]}" stroke-width="0.75"/>')
    a(f'            <rect x="211.0" y="119.3" width="11.0" height="1.2" rx="0.6" fill="{C["pin_shad"]}" opacity="0.85"/>')
    a(f'            <line x1="212.5" y1="118.5" x2="219.5" y2="118.5" stroke="{C["white"]}" stroke-width="0.55" stroke-linecap="round" opacity="0.8"/>')
    a('          </g>')
    a('        </g>')

    a('      </g>')  # end hana_head_rig

    # ------------------------------------------------------------------
    # 8. Outward-Cover Open Book + Animated Near Arm
    # ------------------------------------------------------------------
    p.extend(_render_book(page_p, ribbon_sway))
    p.extend(_render_near_arm_and_hand(turn_phase, page_p))

    a('    </g>')  # end hana_upper_body
    a('  </g>')  # end hana_root
    return "\n".join(p)


# ----------------------------------------------------------------------
# Self-Test 4-Beat Inspection Sheet
# ----------------------------------------------------------------------
def _build_preview_svg(t: float, motion: dict) -> str:
    """Wrap Hana in a full 1280x720 preview frame on a soft cream backdrop with bench/floor guides."""
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
{get_defs()}
  </defs>
  <rect x="0" y="0" width="1280" height="720" fill="#FAF6EC"/>
  <!-- Subtle bench & floor horizon reference for self-test QA -->
  <rect x="300" y="486" width="680" height="36" rx="8" fill="#DED5C4" stroke="#B7AC98" stroke-width="1.5"/>
  <rect x="300" y="522" width="680" height="68" fill="#E8E1D3"/>
  <rect x="0" y="590" width="1280" height="130" fill="#EFEAE0"/>
  <line x1="0" y1="590" x2="1280" y2="590" stroke="#CEC6B6" stroke-width="1.5"/>
{render_hana(t, motion, duration=10.0)}
</svg>
'''


def main() -> None:
    out_dir = Path("/home/dre/Ia/anime three js/hana_trem_animacao/out")
    out_dir.mkdir(parents=True, exist_ok=True)
    sheet_path = out_dir / "test_hana_beats.png"

    beats = [
        ("t = 0.50s (Reading)", 0.50, {"bump_y": 0.4, "sway_x": -0.5}),
        ("t = 4.35s (Window Glance + Blink)", 4.35, {"bump_y": -0.3, "sway_x": 0.6}),
        ("t = 6.95s (Mid-Page-Turn)", 6.95, {"bump_y": 0.2, "sway_x": 0.2}),
        ("t = 8.85s (Reading + Blink)", 8.85, {"bump_y": -0.4, "sway_x": -0.4}),
    ]

    # Verify exact periodicity at t=0.0 and t=10.0
    assert render_hana(0.0, {}, 10.0) == render_hana(10.0, {}, 10.0), "Periodicity mismatch at t=0 vs t=10!"

    tiles: list[Image.Image] = []
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        for idx, (label, t_val, mot) in enumerate(beats):
            svg_file = tmp / f"beat_{idx}.svg"
            png_file = tmp / f"beat_{idx}.png"
            svg_file.write_text(_build_preview_svg(t_val, mot), encoding="utf-8")
            subprocess.run(
                ["/usr/bin/resvg", "--width", "960", "--height", "540", str(svg_file), str(png_file)],
                check=True,
                capture_output=True,
                text=True,
            )
            img = Image.open(png_file).convert("RGB")
            draw = ImageDraw.Draw(img)
            draw.rectangle([16, 16, 410, 54], fill=(46, 40, 38))
            draw.text((28, 28), label, fill=(250, 246, 236), font=ImageFont.load_default())
            tiles.append(img)

    sheet = Image.new("RGB", (1920, 1080), (240, 235, 224))
    positions = [(0, 0), (960, 0), (0, 540), (960, 540)]
    for tile, pos in zip(tiles, positions):
        sheet.paste(tile, pos)

    # Crisp 2px divider lines between quadrants
    sdraw = ImageDraw.Draw(sheet)
    sdraw.line([(960, 0), (960, 1080)], fill=(180, 170, 155), width=2)
    sdraw.line([(0, 540), (1920, 540)], fill=(180, 170, 155), width=2)

    sheet.save(sheet_path)
    print(f"Saved 2x2 beat sheet to {sheet_path} ({sheet_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
