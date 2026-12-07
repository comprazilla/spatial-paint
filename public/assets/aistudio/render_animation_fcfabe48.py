"""Master 2.5D compositor & renderer for Hana reading on a golden-hour commuter train.

Modes:
  python3 render_animation.py --contact-only   # Render 12 keyframes -> 4x3 sheet + hero frame
  python3 render_animation.py                  # Full 240-frame 10s @ 24fps render -> MP4
"""
from __future__ import annotations

import argparse
import math
import multiprocessing as mp
import os
import shutil
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

import scene_window_parallax as win_mod
import scene_cabin_interior as cab_mod
import hana_rig_reading as hana_mod

ROOT_DIR = Path("/home/dre/Ia/anime three js/hana_trem_animacao")
OUT_DIR = ROOT_DIR / "out"
FRAMES_DIR = OUT_DIR / "_frames"
MP4_PATH = OUT_DIR / "hana_trem_lendo.mp4"
CONTACT_PATH = OUT_DIR / "contact_sheet_12frames.png"
HERO_PATH = OUT_DIR / "hero_frame_page_turn.png"

DURATION = 10.0
FPS = 24
TOTAL_FRAMES = int(DURATION * FPS)  # 240
WIDTH = 1280
HEIGHT = 720

CONTACT_TIMES = [0.0, 0.9, 1.85, 2.7, 3.6, 4.35, 5.1, 6.2, 6.95, 7.6, 8.85, 9.6]


def compose_svg(t: float) -> str:
    """Assemble full 1280x720 SVG frame at time t (0 <= t < 10.0s, seamless 10s loop)."""
    u = (t % DURATION) / DURATION
    two_pi = 2.0 * math.pi

    motion = cab_mod.train_motion(t, DURATION)
    win_svg, pole_xs = win_mod.render_window_scenery(t, DURATION)
    cab_back_svg = cab_mod.render_cabin_back(t, motion)
    hana_svg = hana_mod.render_hana(t, motion, DURATION)
    cab_fg_svg = cab_mod.render_cabin_foreground(t, motion, pole_xs)

    # Subtle periodic 2.5D camera breathe & float (zoom >= 1.015 so zero edges ever show)
    cam_scale = 1.0235 + 0.0085 * math.sin(two_pi * u - 0.5)
    cam_dx = 3.8 * math.sin(two_pi * u) + 1.2 * math.cos(two_pi * 2.0 * u)
    cam_dy = 2.2 * math.cos(two_pi * u) + motion.get("bump_y", 0.0) * 0.15

    # Transform around viewport center (640, 360)
    cam_tf = (
        f"translate({640.0 + cam_dx:.3f}, {360.0 + cam_dy:.3f}) "
        f"scale({cam_scale:.5f}) "
        f"translate(-640.0, -360.0)"
    )

    defs_block = "\n".join([
        win_mod.get_defs(),
        cab_mod.get_defs(),
        hana_mod.get_defs(),
    ])

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {HEIGHT}" '
        f'width="{WIDTH}" height="{HEIGHT}">\n'
        f'  <rect x="0" y="0" width="{WIDTH}" height="{HEIGHT}" fill="#EAE6DC"/>\n'
        f'  <defs>\n{defs_block}\n  </defs>\n'
        f'  <g id="scene_camera" transform="{cam_tf}">\n'
        f'    <g id="scene_window">\n{win_svg}\n    </g>\n'
        f'    <g id="scene_cabin_back">\n{cab_back_svg}\n    </g>\n'
        f'    <g id="scene_hana">\n{hana_svg}\n    </g>\n'
        f'    <g id="scene_cabin_foreground">\n{cab_fg_svg}\n    </g>\n'
        f'  </g>\n'
        f'</svg>\n'
    )


def _render_single(args: tuple[int, float, Path, bool]) -> Path:
    idx, t, out_dir, keep_svg = args
    svg_path = out_dir / f"frame_{idx:04d}.svg"
    png_path = out_dir / f"frame_{idx:04d}.png"
    svg_txt = compose_svg(t)
    assert "<image" not in svg_txt.lower(), "Composed SVG must not contain raster <image> tags"
    svg_path.write_text(svg_txt, encoding="utf-8")
    subprocess.run(
        ["/usr/bin/resvg", "--width", str(WIDTH), "--height", str(HEIGHT), str(svg_path), str(png_path)],
        check=True,
        capture_output=True,
        text=True,
    )
    if not keep_svg and svg_path.exists():
        svg_path.unlink()
    return png_path


def run_contact_only() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    tmp_dir = OUT_DIR / "_contact_tmp"
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    tmp_dir.mkdir(parents=True, exist_ok=True)

    tasks = [(i, t, tmp_dir, False) for i, t in enumerate(CONTACT_TIMES)]
    with mp.Pool(processes=min(12, len(tasks))) as pool:
        png_paths = pool.map(_render_single, tasks)

    # Save hero frame at t = 6.95s (index 8) full 1280x720
    hero_src = png_paths[8]
    shutil.copyfile(hero_src, HERO_PATH)
    print(f"OK Hero frame (t=6.95s) -> {HERO_PATH}")

    # Build 4x3 contact sheet (each tile 640x360 -> 2560x1080 + clean dark strip bars)
    tw, th = 640, 360
    sheet = Image.new("RGB", (tw * 4, th * 3), (24, 24, 28))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()
    beats = [
        "0.00s Loop start",
        "0.90s Reading + pole",
        "1.85s Blink 1",
        "2.70s Reading scan",
        "3.60s Gaze -> window",
        "4.35s Blink 2 (window)",
        "5.10s Sunlit window",
        "6.20s Return + turn start",
        "6.95s HERO Page Turn",
        "7.60s Page settle",
        "8.85s Blink 3",
        "9.60s Loop wrap",
    ]
    for i, (t, png_p) in enumerate(zip(CONTACT_TIMES, png_paths)):
        col = i % 4
        row = i // 4
        tile = Image.open(png_p).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
        x0, y0 = col * tw, row * th
        sheet.paste(tile, (x0, y0))
        draw.rectangle([x0 + 8, y0 + 8, x0 + 188, y0 + 28], fill=(20, 22, 26))
        draw.text((x0 + 14, y0 + 12), f"t={t:.2f}s | {beats[i].split(' ', 1)[1]}", fill=(246, 236, 212), font=font)

    sheet.save(CONTACT_PATH)
    shutil.rmtree(tmp_dir)
    print(f"OK 12-frame contact sheet -> {CONTACT_PATH}")


def run_full_render() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    if FRAMES_DIR.exists():
        shutil.rmtree(FRAMES_DIR)
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)

    tasks = [(i, i / float(FPS), FRAMES_DIR, False) for i in range(TOTAL_FRAMES)]
    with mp.Pool(processes=12) as pool:
        pool.map(_render_single, tasks, chunksize=5)

    cmd = [
        "/usr/bin/ffmpeg",
        "-y",
        "-framerate",
        str(FPS),
        "-i",
        str(FRAMES_DIR / "frame_%04d.png"),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "17",
        "-preset",
        "medium",
        "-movflags",
        "+faststart",
        str(MP4_PATH),
    ]
    subprocess.run(cmd, check=True)
    shutil.rmtree(FRAMES_DIR)
    print(f"OK Rendered MP4 -> {MP4_PATH} ({MP4_PATH.stat().st_size} bytes)")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--contact-only", action="store_true")
    args = parser.parse_args()
    if args.contact_only:
        run_contact_only()
    else:
        run_full_render()


if __name__ == "__main__":
    main()
