import AVFoundation
// join <video.mp4> <sound.wav> <out.mp4> : keeps the picture as it is and adds the sound as AAC
let a = CommandLine.arguments, v = AVURLAsset(url: URL(fileURLWithPath: a[1])), s = AVURLAsset(url: URL(fileURLWithPath: a[2])), out = URL(fileURLWithPath: a[3]); try? FileManager.default.removeItem(at: out)
let vt = v.tracks(withMediaType: .video)[0], st = s.tracks(withMediaType: .audio)[0]
let rv = try! AVAssetReader(asset: v), ov = AVAssetReaderTrackOutput(track: vt, outputSettings: nil); rv.add(ov); rv.startReading()
let rs = try! AVAssetReader(asset: s), os = AVAssetReaderTrackOutput(track: st, outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM]); rs.add(os); rs.startReading()
let w = try! AVAssetWriter(outputURL: out, fileType: .mp4); w.shouldOptimizeForNetworkUse = true
let iv = AVAssetWriterInput(mediaType: .video, outputSettings: nil, sourceFormatHint: (vt.formatDescriptions[0] as! CMFormatDescription)), ia = AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192000])
w.add(iv); w.add(ia); w.startWriting(); w.startSession(atSourceTime: .zero); let g = DispatchGroup()
for (i, o, q) in [(iv, ov, "v"), (ia, os, "a")] { g.enter(); i.requestMediaDataWhenReady(on: DispatchQueue(label: q)) { while i.isReadyForMoreMediaData { if let b = o.copyNextSampleBuffer() { i.append(b) } else { i.markAsFinished(); g.leave(); return } } } }
g.wait(); let d = DispatchSemaphore(value: 0); w.finishWriting { d.signal() }; d.wait(); print(w.status == .completed ? "ok" : "failed \(String(describing: w.error))")
