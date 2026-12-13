"""Build the camera, scale guides, and compositor from Blender's factory scene."""
from math import cos, sin, radians, sqrt, tau
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from lens import optics


def orbit(angle):
    distance = 183 - 13.6*cos(angle - .84)
    el = radians(2.80 + 1.49*sin(angle + .24))
    roll = radians(1.4 + 2.65*cos(angle + .45))
    az = .006*sin(angle + .9)
    return distance, el, roll, az, .25 + .116*sin(angle + .24)


def add_camera(scene, path):
    data = bpy.data.cameras.new("Wide film gate")
    data.sensor_fit = 'HORIZONTAL'
    data.lens = data.sensor_width * 177 / (24.8 * 16/9)
    camera = bpy.data.objects.new("Orbit", data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.rotation_mode = 'QUATERNION'
    # Animate past both ends to preserve velocity across the seam.
    for frame in range(-29, 392, 6):
        angle = tau * ((frame - 1) % 360) / 360
        distance, el, roll, az, dy = path(angle)
        back = Vector((cos(el)*cos(az), cos(el)*sin(az), sin(el)))
        east = Vector((-sin(az), cos(az), 0))
        north = back.cross(east)
        right = east*cos(roll) - north*sin(roll)
        up = east*sin(roll) + north*cos(roll)
        camera.location = distance * back
        camera.rotation_quaternion = Matrix((right, up, back)).transposed().to_quaternion()
        dx = .384
        width = distance * data.sensor_width / data.lens
        data.shift_x = (dx*cos(roll) - dy*sin(roll)) / width
        data.shift_y = (dx*sin(roll) + dy*cos(roll)) / width
        camera.keyframe_insert("location", frame=frame)
        camera.keyframe_insert("rotation_quaternion", frame=frame)
        data.keyframe_insert("shift_x", frame=frame)
        data.keyframe_insert("shift_y", frame=frame)


def build(plate=None, path=orbit):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Astra | Black Hole"
    scene.frame_start = 1
    scene.frame_end = 360
    render = scene.render
    render.fps = 30
    render.resolution_x = 3840
    render.resolution_y = 2160
    render.resolution_percentage = 100
    render.motion_blur_shutter = .46
    render.threads_mode = 'FIXED'
    render.threads = 18
    render.engine = 'CYCLES'
    render.compositor_device = 'CPU'
    render.compositor_precision = 'FULL'
    render.image_settings.file_format = 'PNG'
    render.image_settings.color_mode = 'RGB'
    render.image_settings.color_depth = '16'
    render.image_settings.compression = 15
    render.filepath = '//frames/Orbit_'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    for key, default, high in [('Ray samples', 19, 129), ('Ring samples', 385, 1025), ('Volume samples', 5, 15)]:
        scene[key] = default
        scene.id_properties_ui(key).update(min=1, max=high)
    for file in ('kerr.cpp', 'astra.py'):
        text = bpy.data.texts.new(file)
        text.write((HERE / file).read_text())
        text.cursor_set(0)

    spin = .19
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1+sqrt(1-spin**2))
    hole = bpy.context.object
    hole.name = 'Kerr'
    hole.data.name = 'Horizon guide'
    hole.color = (.008, .01, .02, 1.)
    hole["Spin"] = spin
    hole.id_properties_ui("Spin").update(min=0., max=.75, description="Dimensionless spin around local Z")
    hole.hide_render = True
    for radius, label in [(5.363889, 'Last stable orbit'), (8.85, 'Hot band'), (24.85, 'Outer gas')]:
        bpy.ops.mesh.primitive_circle_add(vertices=256, radius=radius)
        ring = bpy.context.object
        ring.name = label + ' | guide'
        ring.parent = hole
        ring.hide_render = True
        ring.color = (1, .48, .2, 1)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = hole
    hole.select_set(True)
    add_camera(scene, path)
    scene.frame_set(1)
    if plate:
        hdr = bpy.data.images.load(str(plate))
        hdr.name = 'Orbit | linear light'
        hdr.use_fake_user = True
        hdr.source = 'SEQUENCE'
    else:
        hdr = None
    optics(scene, hdr)
    return scene


if __name__ == "__main__" and bpy.app.background:
    import astra
    astra.activate(build())
