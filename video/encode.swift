import AVFoundation
import AppKit
// encode <frames dir> <out.mp4> <fps> : joins numbered JPEG frames into an H.264 video
let a = CommandLine.arguments, dir = a[1], fps = Int32(a[3])!
let files = try! FileManager.default.contentsOfDirectory(atPath: dir).filter { $0.hasSuffix(".jpg") }.sorted()
let url = URL(fileURLWithPath: a[2]); try? FileManager.default.removeItem(at: url)
let W = 1920, H = 1080, writer = try! AVAssetWriter(outputURL: url, fileType: .mp4); writer.shouldOptimizeForNetworkUse = true
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H, AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2], AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 5_000_000, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel, AVVideoMaxKeyFrameIntervalKey: 60]])
let pix = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: W, kCVPixelBufferHeightKey as String: H])
input.expectsMediaDataInRealTime = false; writer.add(input); writer.startWriting(); writer.startSession(atSourceTime: .zero)
for (i, f) in files.enumerated() { autoreleasepool {
  while !input.isReadyForMoreMediaData { usleep(2000) }
  var b: CVPixelBuffer?; CVPixelBufferPoolCreatePixelBuffer(nil, pix.pixelBufferPool!, &b); CVPixelBufferLockBaseAddress(b!, [])
  let c = CGContext(data: CVPixelBufferGetBaseAddress(b!), width: W, height: H, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(b!), space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
  let im = NSImage(contentsOfFile: dir + "/" + f)!.cgImage(forProposedRect: nil, context: nil, hints: nil)!
  c.draw(im, in: CGRect(x: 0, y: 0, width: W, height: H)); CVPixelBufferUnlockBaseAddress(b!, [])
  if !pix.append(b!, withPresentationTime: CMTime(value: Int64(i), timescale: fps)) { fatalError("frame \(i): \(String(describing: writer.error))") }
} }
input.markAsFinished(); let done = DispatchSemaphore(value: 0); writer.finishWriting { done.signal() }; done.wait()
print(writer.status == .completed ? "ok \(files.count) frames" : "failed \(String(describing: writer.error))")
