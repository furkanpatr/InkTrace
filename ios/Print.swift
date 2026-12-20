import UIKit

enum OutputError: Error { case invalid }

struct PrintJob: Decodable {
    struct Tile: Decodable {
        let width, height, left, top: CGFloat
        let row, col, rows, cols, bitmap: Int
    }

    let sheets: [[Tile]]
    let bitmaps: [String]

    func write(to url: URL) throws {
        guard (1...100).contains(sheets.count), (1...14).contains(bitmaps.count) else {
            throw OutputError.invalid
        }
        let images = try bitmaps.map { value -> UIImage in
            guard let bytes = Data(base64Encoded: value), let image = UIImage(data: bytes) else {
                throw OutputError.invalid
            }
            return image
        }
        let unit: CGFloat = 72 / 2.54
        let page = CGRect(x: 0, y: 0, width: 21 * unit, height: 29.7 * unit)
        let renderer = UIGraphicsPDFRenderer(bounds: page)
        try renderer.writePDF(to: url) { pdf in
            for (index, tiles) in sheets.enumerated() {
                pdf.beginPage()
                for tile in tiles {
                    let dx = CGFloat(tile.col) * 18, dy = CGFloat(tile.row) * 27
                    let box = CGRect(x: (1.5 + tile.left) * unit, y: (1.25 + tile.top) * unit,
                                     width: min(18, tile.width - dx) * unit,
                                     height: min(27, tile.height - dy) * unit)
                    let context = pdf.cgContext
                    context.saveGState()
                    context.clip(to: box)
                    images[tile.bitmap].draw(in: CGRect(x: box.minX - dx * unit, y: box.minY - dy * unit,
                        width: tile.width * unit, height: tile.height * unit))
                    context.restoreGState()
                    context.setStrokeColor(UIColor.black.cgColor)
                    context.setLineWidth(0.5)
                    for x in [box.minX, box.maxX] {
                        for y in [box.minY, box.maxY] {
                            let sx: CGFloat = x == box.minX ? -1 : 1
                            let sy: CGFloat = y == box.minY ? -1 : 1
                            context.move(to: CGPoint(x: x + sx, y: y))
                            context.addLine(to: CGPoint(x: x + sx * 7, y: y))
                            context.move(to: CGPoint(x: x, y: y + sy))
                            context.addLine(to: CGPoint(x: x, y: y + sy * 7))
                        }
                    }
                    context.strokePath()
                    var label = String(format: "%g cm", Double(tile.width))
                    if tile.cols * tile.rows > 1 {
                        label += "  [\(tile.row+1)/\(tile.rows), \(tile.col+1)/\(tile.cols)]"
                    }
                    let style = NSMutableParagraphStyle()
                    style.alignment = .center
                    (label as NSString).draw(in: CGRect(x: box.minX, y: box.maxY + 2,
                        width: box.width, height: 10), withAttributes: [.font: UIFont.systemFont(ofSize: 7),
                        .foregroundColor: UIColor.black, .paragraphStyle: style])
                }
                // Tick centres are exactly one centimetre apart at actual size.
                let line = UIBezierPath()
                line.lineWidth = 0.5
                let y = 28.75 * unit
                line.move(to: CGPoint(x: 14 * unit, y: y))
                line.addLine(to: CGPoint(x: 19 * unit, y: y))
                for tick in 0...5 {
                    let x = CGFloat(14 + tick) * unit
                    line.move(to: CGPoint(x: x, y: y))
                    line.addLine(to: CGPoint(x: x, y: y - 6))
                }
                UIColor.black.setStroke()
                line.stroke()
                ("5 cm" as NSString).draw(at: CGPoint(x: 13 * unit, y: y - 8),
                    withAttributes: [.font: UIFont.systemFont(ofSize: 7), .foregroundColor: UIColor.black])
                let footer = "InkTrace · \(index + 1)/\(sheets.count) · 100%"
                (footer as NSString).draw(at: CGPoint(x: 1.5 * unit, y: page.height - 22),
                    withAttributes: [.font: UIFont.systemFont(ofSize: 8), .foregroundColor: UIColor.black])
            }
        }
    }

    static func decode(_ message: [String: Any]) throws -> PrintJob {
        let job = try JSONDecoder().decode(PrintJob.self, from: JSONSerialization.data(withJSONObject: message))
        for sheet in job.sheets {
            guard (1...100).contains(sheet.count) else { throw OutputError.invalid }
            for tile in sheet {
                guard job.bitmaps.indices.contains(tile.bitmap), tile.width > 0, tile.width <= 180,
                      tile.height > 0, (1...100).contains(tile.rows), (1...10).contains(tile.cols),
                      (0..<tile.rows).contains(tile.row), (0..<tile.cols).contains(tile.col)
                else { throw OutputError.invalid }
            }
        }
        return job
    }
}
