// mactools: the macOS-only part of the book digitizer.
// It renders PDF pages to PNG, re-encodes images as JPEG for upload,
// and runs Apple Vision text recognition. All output is JSON on stdout.
//
// Build: swiftc -O -swift-version 5 native/mactools.swift -o bin/mactools

import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

let usage = """
usage:
  mactools info <pdf>
  mactools render <pdf> <outdir> [--pages 1-5,7] [--scale 2] [--split none|halves]
  mactools jpeg <in.png> <out.jpg> [--quality 0.92] [--max-edge 2576]
  mactools crop <in.png> <out.png> --rect x,y,width,height [--scale 2]   (rect as fractions of the image)
  mactools ocr <language> <image>...      (language such as ar-SA or en-US)
  mactools languages
"""

struct Failure: Error, CustomStringConvertible {
    let description: String
    init(_ description: String) { self.description = description }
}

func emit(_ object: Any) throws {
    let data = try JSONSerialization.data(
        withJSONObject: object, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
    FileHandle.standardOutput.write(data)
    FileHandle.standardOutput.write(Data("\n".utf8))
}

func openPDF(_ path: String) throws -> CGPDFDocument {
    guard let doc = CGPDFDocument(URL(fileURLWithPath: path) as CFURL) else {
        throw Failure("cannot open PDF: \(path)")
    }
    return doc
}

/// Parses "1-5,7" into [1, 2, 3, 4, 5, 7].
func parsePages(_ spec: String, count: Int) throws -> [Int] {
    var pages: [Int] = []
    for part in spec.split(separator: ",") {
        let bounds = part.split(separator: "-").map { Int($0.trimmingCharacters(in: .whitespaces)) }
        if bounds.count == 1, let n = bounds[0] {
            pages.append(n)
        } else if bounds.count == 2, let a = bounds[0], let b = bounds[1], a <= b {
            pages.append(contentsOf: a...b)
        } else {
            throw Failure("bad page list: \(part)")
        }
    }
    if let bad = pages.first(where: { $0 < 1 || $0 > count }) {
        throw Failure("page \(bad) is outside 1-\(count)")
    }
    return pages
}

/// The page size after applying the page's /Rotate setting.
func pageSize(_ page: CGPDFPage) -> CGSize {
    let box = page.getBoxRect(.cropBox)
    let rotation = ((page.rotationAngle % 360) + 360) % 360
    return (rotation == 90 || rotation == 270)
        ? CGSize(width: box.height, height: box.width) : box.size
}

func renderPage(_ page: CGPDFPage, scale: CGFloat) throws -> CGImage {
    let size = pageSize(page)
    let width = Int((size.width * scale).rounded())
    let height = Int((size.height * scale).rounded())
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
        let ctx = CGContext(
            data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
            space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
    else { throw Failure("cannot create a \(width)x\(height) bitmap") }
    ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
    ctx.interpolationQuality = .high
    ctx.scaleBy(x: scale, y: scale)
    ctx.concatenate(
        page.getDrawingTransform(
            .cropBox, rect: CGRect(origin: .zero, size: size), rotate: 0, preserveAspectRatio: true))
    ctx.drawPDFPage(page)
    guard let image = ctx.makeImage() else { throw Failure("rendering failed") }
    return image
}

func write(_ image: CGImage, to url: URL, type: UTType, quality: Double? = nil) throws {
    guard
        let dest = CGImageDestinationCreateWithURL(
            url as CFURL, type.identifier as CFString, 1, nil)
    else { throw Failure("cannot create \(url.path)") }
    var options: [CFString: Any] = [:]
    if let quality { options[kCGImageDestinationLossyCompressionQuality] = quality }
    CGImageDestinationAddImage(dest, image, options as CFDictionary)
    guard CGImageDestinationFinalize(dest) else { throw Failure("cannot write \(url.path)") }
}

func loadImage(_ path: String) throws -> CGImage {
    guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
        let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
    else { throw Failure("cannot read image: \(path)") }
    return image
}

/// Reads "--flag value" pairs that follow the positional arguments.
func options(_ args: ArraySlice<String>) throws -> [String: String] {
    var result: [String: String] = [:]
    var rest = args
    while let flag = rest.popFirst() {
        guard flag.hasPrefix("--"), let value = rest.popFirst() else {
            throw Failure("expected --option value, got: \(flag)")
        }
        result[String(flag.dropFirst(2))] = value
    }
    return result
}

func info(_ args: [String]) throws {
    guard let path = args.first else { throw Failure(usage) }
    let doc = try openPDF(path)
    var pages: [[String: Any]] = []
    for n in stride(from: 1, through: doc.numberOfPages, by: 1) {
        guard let page = doc.page(at: n) else { continue }
        let size = pageSize(page)
        pages.append(["page": n, "width": Double(size.width), "height": Double(size.height)])
    }
    try emit(["pageCount": doc.numberOfPages, "pages": pages])
}

func render(_ args: [String]) throws {
    guard args.count >= 2 else { throw Failure(usage) }
    let doc = try openPDF(args[0])
    let outDir = URL(fileURLWithPath: args[1], isDirectory: true)
    let opts = try options(args.dropFirst(2))
    guard let scale = Double(opts["scale"] ?? "2"), scale > 0, scale <= 8 else {
        throw Failure("bad --scale")
    }
    let split = opts["split"] ?? "none"
    guard ["none", "halves"].contains(split) else { throw Failure("bad --split: \(split)") }
    let list =
        try opts["pages"].map { try parsePages($0, count: doc.numberOfPages) }
        ?? Array(stride(from: 1, through: doc.numberOfPages, by: 1))

    try FileManager.default.createDirectory(at: outDir, withIntermediateDirectories: true)
    var manifest: [[String: Any]] = []
    for n in list {
        guard let page = doc.page(at: n) else { throw Failure("missing page \(n)") }
        let image = try renderPage(page, scale: CGFloat(scale))
        var parts: [(side: String, rect: CGRect)] = [
            ("", CGRect(x: 0, y: 0, width: image.width, height: image.height))
        ]
        if split == "halves" {
            let half = image.width / 2
            parts = [
                ("L", CGRect(x: 0, y: 0, width: half, height: image.height)),
                ("R", CGRect(x: half, y: 0, width: image.width - half, height: image.height)),
            ]
        }
        for part in parts {
            guard let cropped = image.cropping(to: part.rect) else {
                throw Failure("cropping failed on page \(n)")
            }
            let name = String(format: "p%04ld", n) + part.side + ".png"
            try write(cropped, to: outDir.appendingPathComponent(name), type: .png)
            manifest.append([
                "pdfPage": n, "side": part.side, "file": name,
                "width": cropped.width, "height": cropped.height,
            ])
        }
    }
    try emit(manifest)
}

func resize(_ image: CGImage, factor: Double) throws -> CGImage {
    let width = max(1, Int((Double(image.width) * factor).rounded()))
    let height = max(1, Int((Double(image.height) * factor).rounded()))
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
        let ctx = CGContext(
            data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
            space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
    else { throw Failure("cannot create a \(width)x\(height) bitmap") }
    ctx.interpolationQuality = .high
    ctx.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    guard let result = ctx.makeImage() else { throw Failure("resizing failed") }
    return result
}

func jpeg(_ args: [String]) throws {
    guard args.count >= 2 else { throw Failure(usage) }
    let opts = try options(args.dropFirst(2))
    guard let quality = Double(opts["quality"] ?? "0.92"), quality > 0, quality <= 1 else {
        throw Failure("bad --quality")
    }
    guard let maxEdge = Int(opts["max-edge"] ?? "0"), maxEdge >= 0 else {
        throw Failure("bad --max-edge")
    }
    var image = try loadImage(args[0])
    let longest = max(image.width, image.height)
    if maxEdge > 0 && longest > maxEdge {
        image = try resize(image, factor: Double(maxEdge) / Double(longest))
    }
    try write(image, to: URL(fileURLWithPath: args[1]), type: .jpeg, quality: quality)
    try emit(["file": args[1], "width": image.width, "height": image.height])
}

func crop(_ args: [String]) throws {
    guard args.count >= 2 else { throw Failure(usage) }
    let opts = try options(args.dropFirst(2))
    let parts = (opts["rect"] ?? "").split(separator: ",").compactMap { Double($0) }
    guard parts.count == 4, parts.allSatisfy({ $0 >= 0 && $0 <= 1 }), parts[2] > 0, parts[3] > 0 else {
        throw Failure("--rect needs x,y,width,height as fractions between 0 and 1")
    }
    guard let scale = Double(opts["scale"] ?? "1"), scale > 0, scale <= 8 else {
        throw Failure("bad --scale")
    }
    let image = try loadImage(args[0])
    let width = Double(image.width)
    let height = Double(image.height)
    let rect = CGRect(
        x: parts[0] * width, y: parts[1] * height, width: parts[2] * width, height: parts[3] * height
    ).integral
    guard let cropped = image.cropping(to: rect) else { throw Failure("cropping failed") }
    let output = scale == 1 ? cropped : try resize(cropped, factor: scale)
    try write(output, to: URL(fileURLWithPath: args[1]), type: .png)
    try emit(["file": args[1], "width": output.width, "height": output.height])
}

func ocr(_ args: [String]) throws {
    guard args.count >= 2 else { throw Failure(usage) }
    let language = args[0]
    var results: [[String: Any]] = []
    for path in args.dropFirst() {
        let image = try loadImage(path)
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        request.recognitionLanguages = [language]
        try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
        var lines: [[String: Any]] = []
        for observation in request.results ?? [] {
            guard let candidate = observation.topCandidates(1).first else { continue }
            let box = observation.boundingBox  // fractions of the image, origin at bottom-left
            lines.append([
                "text": candidate.string,
                "confidence": Double(candidate.confidence),
                // x, y, width, height as fractions of the image, origin at top-left
                "box": [
                    Double(box.minX), Double(1 - box.maxY), Double(box.width), Double(box.height),
                ],
            ])
        }
        results.append([
            "file": URL(fileURLWithPath: path).lastPathComponent, "language": language,
            "width": image.width, "height": image.height, "lines": lines,
        ])
    }
    try emit(results)
}

func languages() throws {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    try emit(try request.supportedRecognitionLanguages())
}

let arguments = Array(CommandLine.arguments.dropFirst())
do {
    guard let command = arguments.first else { throw Failure(usage) }
    let rest = Array(arguments.dropFirst())
    switch command {
    case "info": try info(rest)
    case "render": try render(rest)
    case "jpeg": try jpeg(rest)
    case "crop": try crop(rest)
    case "ocr": try ocr(rest)
    case "languages": try languages()
    default: throw Failure(usage)
    }
} catch {
    FileHandle.standardError.write(Data("mactools: \(error)\n".utf8))
    exit(1)
}
