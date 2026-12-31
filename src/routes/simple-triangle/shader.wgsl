@vertex
fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
    var pos = array(vec2f(0, 0.5), vec2f(-0.5, -0.5), vec2f(0.5, -0.5));
    return vec4f(pos[i], 0, 1);
}

@fragment
fn fs() -> @location(0) vec4f {
    return vec4f(1, 1, 0.3, 1);
}
