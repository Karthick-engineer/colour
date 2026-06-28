import { SHADER_URL, WORKGROUP } from "../config";
import type { EnhanceParams, ImageProcessor, PixelImage } from "../types";

/**
 * WebGPU compute backend. Loads the shared WGSL shader, then for each image
 * uploads RGBA8 into a storage buffer, dispatches one invocation per pixel and
 * reads back the enhanced result. The pipeline/device are created once and
 * reused across images.
 */
export class WebGPUProcessor implements ImageProcessor {
  readonly backend = "webgpu" as const;

  private constructor(
    private readonly device: GPUDevice,
    private readonly pipeline: GPUComputePipeline,
  ) {}

  static async create(shaderSource?: string): Promise<WebGPUProcessor> {
    const gpu = (navigator as unknown as { gpu?: GPU }).gpu;
    if (!gpu) throw new Error("WebGPU unavailable");
    const adapter = await gpu.requestAdapter();
    if (!adapter) throw new Error("No WebGPU adapter");
    const device = await adapter.requestDevice();

    const code = shaderSource ?? (await (await fetch(SHADER_URL)).text());
    const module = device.createShaderModule({ code });
    const pipeline = device.createComputePipeline({
      layout: "auto",
      compute: { module, entryPoint: "main" },
    });
    return new WebGPUProcessor(device, pipeline);
  }

  async enhance(image: PixelImage, p: EnhanceParams): Promise<PixelImage> {
    const { width, height, data } = image;
    const pixelCount = width * height;
    const byteLength = pixelCount * 4;
    const device = this.device;

    // Pack RGBA8 -> u32 per pixel (matches the WGSL unpack()).
    const packed = new Uint32Array(data.buffer.slice(0) as ArrayBuffer);

    const inputBuf = device.createBuffer({
      size: byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(inputBuf, 0, packed);

    const outputBuf = device.createBuffer({
      size: byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    });

    // Params uniform: 2×u32 + 3×f32 + 3×f32 padding = 32 bytes.
    const params = new ArrayBuffer(32);
    new Uint32Array(params, 0, 2).set([width, height]);
    new Float32Array(params, 8, 3).set([p.contrast, p.saturation, p.sharpen]);
    const paramsBuf = device.createBuffer({
      size: params.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(paramsBuf, 0, params);

    const bindGroup = device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: paramsBuf } },
        { binding: 1, resource: { buffer: inputBuf } },
        { binding: 2, resource: { buffer: outputBuf } },
      ],
    });

    const readBuf = device.createBuffer({
      size: byteLength,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(
      Math.ceil(width / WORKGROUP),
      Math.ceil(height / WORKGROUP),
    );
    pass.end();
    encoder.copyBufferToBuffer(outputBuf, 0, readBuf, 0, byteLength);
    device.queue.submit([encoder.finish()]);

    await readBuf.mapAsync(GPUMapMode.READ);
    const result = new Uint8ClampedArray(readBuf.getMappedRange().slice(0));
    readBuf.unmap();

    inputBuf.destroy();
    outputBuf.destroy();
    paramsBuf.destroy();
    readBuf.destroy();

    return { width, height, data: result };
  }

  dispose(): void {
    this.device.destroy();
  }
}
