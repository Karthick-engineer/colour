// image_process.wgsl — GPU compute pipeline for document image enhancement.
//
// One invocation per pixel. Applies, in order:
//   1. contrast stretch around mid-grey
//   2. saturation adjustment
//   3. a light unsharp-mask style sharpen (using neighbouring texels)
//
// Tunables are supplied via the `Params` uniform so the same shader serves
// multiple presets without recompilation (DRY).

struct Params {
  width      : u32,
  height     : u32,
  contrast   : f32,  // 1.0 = identity
  saturation : f32,  // 1.0 = identity
  sharpen    : f32,  // 0.0 = off
  _pad0      : f32,
  _pad1      : f32,
  _pad2      : f32,
};

@group(0) @binding(0) var<uniform> params : Params;
@group(0) @binding(1) var<storage, read> input  : array<u32>;  // packed RGBA8
@group(0) @binding(2) var<storage, read_write> output : array<u32>;

fn unpack(px : u32) -> vec4<f32> {
  return vec4<f32>(
    f32(px & 0xffu),
    f32((px >> 8u) & 0xffu),
    f32((px >> 16u) & 0xffu),
    f32((px >> 24u) & 0xffu)
  ) / 255.0;
}

fn pack(c : vec4<f32>) -> u32 {
  let q = clamp(c, vec4<f32>(0.0), vec4<f32>(1.0)) * 255.0 + vec4<f32>(0.5);
  return (u32(q.r)) | (u32(q.g) << 8u) | (u32(q.b) << 16u) | (u32(q.a) << 24u);
}

fn sample(x : i32, y : i32) -> vec4<f32> {
  let cx = clamp(x, 0, i32(params.width) - 1);
  let cy = clamp(y, 0, i32(params.height) - 1);
  return unpack(input[u32(cy) * params.width + u32(cx)]);
}

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid : vec3<u32>) {
  if (gid.x >= params.width || gid.y >= params.height) {
    return;
  }
  let idx = gid.y * params.width + gid.x;
  var c = unpack(input[idx]);
  let a = c.a;

  // 1. contrast around 0.5
  c = vec4<f32>((c.rgb - vec3<f32>(0.5)) * params.contrast + vec3<f32>(0.5), a);

  // 2. saturation against luma
  let luma = dot(c.rgb, vec3<f32>(0.2126, 0.7152, 0.0722));
  c = vec4<f32>(mix(vec3<f32>(luma), c.rgb, params.saturation), a);

  // 3. unsharp mask
  if (params.sharpen > 0.0) {
    let xi = i32(gid.x);
    let yi = i32(gid.y);
    let blur = (sample(xi - 1, yi) + sample(xi + 1, yi) +
                sample(xi, yi - 1) + sample(xi, yi + 1)) * 0.25;
    c = vec4<f32>(c.rgb + (c.rgb - blur.rgb) * params.sharpen, a);
  }

  output[idx] = pack(c);
}
