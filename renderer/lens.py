import bpy

def optics(scene, plate=None):
    group = bpy.data.node_groups.new("Astra • Lens", "CompositorNodeTree")
    scene.compositor_effects.new("Astra • Lens").node_group = group
    group.interface.new_socket(name="Image", in_out='OUTPUT', socket_type='NodeSocketColor')
    def node(kind, x, label):
        item = group.nodes.new(kind)
        item.location = x, 300
        item.label = label
        item.width = 205
        return item
    source = node('CompositorNodeImage' if plate else 'CompositorNodeRLayers', -1305, "Light at the camera")
    if plate:
        source.image = plate
        source.frame_duration = scene.frame_end
        source.frame_start = 1
        source.use_auto_refresh = True
        source.use_cyclic = True
    prev = node('CompositorNodeBlur', -1040, "Optical resolution")
    prev.inputs['Size'].default_value = (1.37, 1.37)
    group.links.new(source.outputs['Image'], prev.inputs['Image'])
    for i,(kind, threshold, strength, size, tint) in enumerate([
        ('Fog Glow', .84, .21, .293, (1., .62, .32, 1.)),
        ('Fog Glow', .68, 1.12, .675, (.95, .87, 1., 1.)),
        ('Bloom', .71, .236, .839, (.81, .818, 1., 1.))]):
        item = node('CompositorNodeGlare', -775+265*i, ['Halation', 'Near scatter', 'Veiling glare'][i])
        for key,value in {'Type': kind, 'Quality': 'High', 'Threshold': threshold, 'Smoothness': .25,
                          'Strength': strength, 'Size': size, 'Tint': tint}.items():
            item.inputs[key].default_value=value
        group.links.new(prev.outputs['Image'],item.inputs['Image'])
        prev = item
    exp = node('CompositorNodeExposure', 20, "Exposure")
    exp.inputs['Exposure'].default_value = -1.52
    group.links.new(prev.outputs['Image'], exp.inputs['Image'])
    group.links.new(exp.outputs['Image'], node('NodeGroupOutput',285,"Final").inputs['Image'])
