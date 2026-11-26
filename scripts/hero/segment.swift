import Vision
import CoreImage
import AppKit
let args = CommandLine.arguments
let url = URL(fileURLWithPath: args[1])
let ci = CIImage(contentsOf: url)!
let handler = VNImageRequestHandler(ciImage: ci)
let fg = VNGenerateForegroundInstanceMaskRequest()
let person = VNGeneratePersonSegmentationRequest(); person.qualityLevel = .accurate
try handler.perform([fg, person])
let ctx = CIContext()
func save(_ pb: CVPixelBuffer, _ name: String) {
  let img = CIImage(cvPixelBuffer: pb)
  let cg = ctx.createCGImage(img, from: img.extent)!
  let rep = NSBitmapImageRep(cgImage: cg)
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: name))
}
if let r = fg.results?.first {
  print("instances:", r.allInstances.count)
  for i in r.allInstances {
    let m = try r.generateScaledMaskForImage(forInstances: IndexSet(integer: i), from: handler)
    save(m, "fg_\(i).png")
  }
}
if let p = person.results?.first { save(p.pixelBuffer, "person.png") }
