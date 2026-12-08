from PIL import Image, ImageDraw, ImageFont
import os
import struct
from io import BytesIO

ICONS_DIR = os.path.join(os.path.dirname(__file__), '..', 'src-tauri', 'icons')

def draw_clock(size, bg_color=(59, 130, 246), clock_color=(255, 255, 255)):
    """Draw a rounded square icon with a clock face."""
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    # Rounded background
    radius = int(size * 0.22)
    margin = 0
    draw.rounded_rectangle(
        [margin, margin, size - margin, size - margin],
        radius=radius,
        fill=bg_color
    )
    
    # Clock circle
    center = size // 2
    clock_radius = int(size * 0.30)
    clock_width = max(2, int(size * 0.04))
    draw.ellipse(
        [center - clock_radius, center - clock_radius,
         center + clock_radius, center + clock_radius],
        outline=clock_color,
        width=clock_width
    )
    
    # Hour hand pointing to 9 (left)
    hour_length = int(clock_radius * 0.5)
    draw.line(
        [(center, center), (center - hour_length, center)],
        fill=clock_color,
        width=max(2, int(size * 0.05))
    )
    
    # Minute hand pointing to 12 (top)
    minute_length = int(clock_radius * 0.7)
    draw.line(
        [(center, center), (center, center - minute_length)],
        fill=clock_color,
        width=max(2, int(size * 0.045))
    )
    
    # Center dot
    dot_radius = max(3, int(size * 0.05))
    draw.ellipse(
        [center - dot_radius, center - dot_radius,
         center + dot_radius, center + dot_radius],
        fill=clock_color
    )
    
    return img

def save_png(img, filename):
    path = os.path.join(ICONS_DIR, filename)
    img.save(path, 'PNG')
    print(f'Saved {path}')

def save_ico(images):
    """Save multiple sizes into a single .ico file."""
    path = os.path.join(ICONS_DIR, 'icon.ico')
    # Pillow ICO saving supports multiple sizes via save_all + append_images
    images[0].save(
        path,
        format='ICO',
        sizes=[(img.width, img.height) for img in images],
        append_images=images[1:]
    )
    print(f'Saved {path}')

def save_icns(images):
    """Save multiple sizes into a single .icns file using icnsutil."""
    try:
        from icnsutil import IcnsFile
    except ImportError:
        print('icnsutil not available, skipping icon.icns')
        return
    
    path = os.path.join(ICONS_DIR, 'icon.icns')
    icns = IcnsFile()
    
    size_to_type = {
        16: 'icp4',
        32: 'icp5',
        64: 'icp6',
        128: 'ic07',
        256: 'ic08',
        512: 'ic09',
        1024: 'ic10',
    }
    
    tmp_paths = []
    for img in images:
        size = img.width
        if size in size_to_type:
            tmp_path = os.path.join(ICONS_DIR, f'_tmp_{size}.png')
            img.save(tmp_path, 'PNG')
            tmp_paths.append(tmp_path)
            icns.add_media(key=size_to_type[size], file=tmp_path)
    
    icns.write(path)
    print(f'Saved {path}')
    
    for tmp_path in tmp_paths:
        os.remove(tmp_path)

def main():
    os.makedirs(ICONS_DIR, exist_ok=True)
    
    # Generate master sizes
    master_1024 = draw_clock(1024)
    master_512 = draw_clock(512)
    master_256 = draw_clock(256)
    master_128 = draw_clock(128)
    master_64 = draw_clock(64)
    master_32 = draw_clock(32)
    master_16 = draw_clock(16)
    
    # Standard Tauri icons
    save_png(master_1024, 'icon.png')
    save_png(master_32, '32x32.png')
    save_png(master_128, '128x128.png')
    save_png(master_256, '128x128@2x.png')
    
    # Windows tile/logos
    sizes = {
        'Square30x30Logo.png': 30,
        'Square44x44Logo.png': 44,
        'Square71x71Logo.png': 71,
        'Square89x89Logo.png': 89,
        'Square107x107Logo.png': 107,
        'Square142x142Logo.png': 142,
        'Square150x150Logo.png': 150,
        'Square284x284Logo.png': 284,
        'Square310x310Logo.png': 310,
        'StoreLogo.png': 50,
    }
    for filename, s in sizes.items():
        save_png(draw_clock(s), filename)
    
    # Multi-size icon containers
    ico_images = [master_16, master_32, master_48, master_128, master_256] if False else [master_256, master_128, master_64, master_32, master_16]
    # Re-generate 48 and 64 if needed
    master_48 = draw_clock(48)
    ico_images = [master_256, master_128, master_64, master_48, master_32, master_16]
    save_ico(ico_images)
    
    icns_images = [master_16, master_32, master_64, master_128, master_256, master_512, master_1024]
    save_icns(icns_images)

if __name__ == '__main__':
    main()
