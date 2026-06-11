const { parseGIF, decompressFrames } = require('gifuct-js');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function overlayPatch(canvas, frame) {
  const { left, top, width, height } = frame.dims;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceIndex = (y * width + x) * 4;
      const alpha = frame.patch[sourceIndex + 3];
      if (alpha === 0) continue;

      const targetIndex = ((top + y) * canvas.width + (left + x)) * 4;
      canvas.data[targetIndex] = frame.patch[sourceIndex];
      canvas.data[targetIndex + 1] = frame.patch[sourceIndex + 1];
      canvas.data[targetIndex + 2] = frame.patch[sourceIndex + 2];
      canvas.data[targetIndex + 3] = alpha;
    }
  }
}

function clearRect(canvas, frame) {
  const { left, top, width, height } = frame.dims;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const targetIndex = ((top + y) * canvas.width + (left + x)) * 4;
      canvas.data[targetIndex] = 0;
      canvas.data[targetIndex + 1] = 0;
      canvas.data[targetIndex + 2] = 0;
      canvas.data[targetIndex + 3] = 0;
    }
  }
}

function cropAndResizeFrame(source, crop, outputWidth, outputHeight) {
  const output = new Uint8ClampedArray(outputWidth * outputHeight * 4);
  const cropX = clamp(crop.x, 0, source.width - 1);
  const cropY = clamp(crop.y, 0, source.height - 1);
  const cropWidth = clamp(crop.width, 1, source.width - cropX);
  const cropHeight = clamp(crop.height, 1, source.height - cropY);

  for (let y = 0; y < outputHeight; y += 1) {
    const sourceY = clamp(Math.floor(cropY + (y / outputHeight) * cropHeight), 0, source.height - 1);

    for (let x = 0; x < outputWidth; x += 1) {
      const sourceX = clamp(Math.floor(cropX + (x / outputWidth) * cropWidth), 0, source.width - 1);
      const sourceIndex = (sourceY * source.width + sourceX) * 4;
      const outputIndex = (y * outputWidth + x) * 4;

      output[outputIndex] = source.data[sourceIndex];
      output[outputIndex + 1] = source.data[sourceIndex + 1];
      output[outputIndex + 2] = source.data[sourceIndex + 2];
      output[outputIndex + 3] = source.data[sourceIndex + 3];
    }
  }

  return output;
}

function parseCrop(rawCrop, defaults) {
  const parsed = typeof rawCrop === 'string' ? JSON.parse(rawCrop) : rawCrop || {};

  return {
    x: Number(parsed.x || 0),
    y: Number(parsed.y || 0),
    width: Number(parsed.width || defaults.width),
    height: Number(parsed.height || defaults.height),
    outputWidth: Number(parsed.outputWidth || defaults.outputWidth),
    outputHeight: Number(parsed.outputHeight || defaults.outputHeight)
  };
}

async function cropAnimatedGif(buffer, rawCrop, defaults) {
  const parsedGif = parseGIF(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
  const frames = decompressFrames(parsedGif, true);
  const logicalWidth = Number(parsedGif.lsd.width);
  const logicalHeight = Number(parsedGif.lsd.height);
  const crop = parseCrop(rawCrop, {
    width: logicalWidth,
    height: logicalHeight,
    ...defaults
  });

  const canvas = {
    width: logicalWidth,
    height: logicalHeight,
    data: new Uint8ClampedArray(logicalWidth * logicalHeight * 4)
  };

  const gif = GIFEncoder();

  for (const frame of frames) {
    const previous = frame.disposalType === 3 ? new Uint8ClampedArray(canvas.data) : null;

    overlayPatch(canvas, frame);

    const rgba = cropAndResizeFrame(canvas, crop, crop.outputWidth, crop.outputHeight);
    const palette = quantize(rgba, 256, { format: 'rgba4444', oneBitAlpha: 127 });
    const indexed = applyPalette(rgba, palette, 'rgba4444');

    gif.writeFrame(indexed, crop.outputWidth, crop.outputHeight, {
      palette,
      delay: Math.max(20, Number(frame.delay || 100)),
      repeat: 0
    });

    if (frame.disposalType === 2) {
      clearRect(canvas, frame);
    } else if (previous) {
      canvas.data.set(previous);
    }
  }

  gif.finish();
  return Buffer.from(gif.bytes());
}

module.exports = {
  cropAnimatedGif
};
