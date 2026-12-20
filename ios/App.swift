import UIKit
import WebKit
import PhotosUI
import ImageIO

@main
final class App: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let main = UIWindow(frame: UIScreen.main.bounds)
        main.rootViewController = Studio()
        window = main
        main.makeKeyAndVisible()
        return true
    }
}

final class Studio: UIViewController, WKNavigationDelegate, WKScriptMessageHandler,
                    WKUIDelegate, PHPickerViewControllerDelegate {
    private var browser: WKWebView!
    private let root = Bundle.main.resourceURL!.appendingPathComponent("Web")
    private var smoke = false
    private var verified = Set<String>()
    private var engineName = "unknown"
    private var english = Locale.preferredLanguages.first?.hasPrefix("en") == true

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(white: 0.07, alpha: 1)
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name: "ink")
        config.userContentController.addScriptMessageHandler(Projects(), contentWorld: .page, name: "projects")
        browser = WKWebView(frame: .zero, configuration: config)
        browser.navigationDelegate = self
        browser.uiDelegate = self
        browser.isOpaque = false
        browser.backgroundColor = view.backgroundColor
        browser.scrollView.contentInsetAdjustmentBehavior = .never
        browser.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(browser)
        let guide = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            browser.topAnchor.constraint(equalTo: guide.topAnchor),
            browser.bottomAnchor.constraint(equalTo: guide.bottomAnchor),
            browser.leadingAnchor.constraint(equalTo: guide.leadingAnchor),
            browser.trailingAnchor.constraint(equalTo: guide.trailingAnchor)
        ])
        #if DEBUG
        smoke = ProcessInfo.processInfo.arguments.contains("--smoke")
        #endif
        browser.loadFileURL(root.appendingPathComponent("index.html"), allowingReadAccessTo: root)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let allowed = action.request.url?.standardizedFileURL == root.appendingPathComponent("index.html").standardizedFileURL
        decisionHandler(allowed ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        alert(message, completionHandler)
    }

    private func alert(_ message: String, _ done: @escaping () -> Void = {}) {
        guard presentedViewController == nil else { done(); return }
        let dialog = UIAlertController(title: "InkTrace", message: message, preferredStyle: .alert)
        dialog.addAction(UIAlertAction(title: english ? "OK" : "Tamam", style: .default) { _ in done() })
        present(dialog, animated: true)
    }

    private func failure() {
        alert(english ? "Could not process this file." : "Dosya işlenemedi.")
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }
        if let lang = body["lang"] as? String { english = lang == "en" }
        do {
            switch action {
            case "pick":
                var configuration = PHPickerConfiguration()
                configuration.filter = .images
                configuration.selectionLimit = 1
                configuration.preferredAssetRepresentationMode = .current
                let picker = PHPickerViewController(configuration: configuration)
                picker.delegate = self
                present(picker, animated: true)
            case "info": showInfo()
            case "share":
                guard let name = body["name"] as? String,
                      ["inktrace-transparent.png","inktrace-stencil.png","inktrace-stencil.svg"].contains(name),
                      let value = body["data"] as? String, let bytes = Data(base64Encoded: value),
                      !bytes.isEmpty else { throw OutputError.invalid }
                try export(name) { try bytes.write(to: $0, options: .atomic) }
            case "pdf":
                let job = try PrintJob.decode(body)
                try export("inktrace.pdf") { try job.write(to: $0) }
            case "tested" where smoke:
                engineName = body["teed"] as? Bool == true ? "TEED" : "Classic " + (body["reason"] as? String ?? "")
                verify("editor")
            #if DEBUG
            case "screen" where smoke:
                guard let index = body["index"] as? Int, (1...10).contains(index) else { return }
                record("SCREEN \(index)")
                waitForCapture(index, attempts: 1440)
            #endif
            default: break
            }
        } catch { failure() }
    }

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let provider = results.first?.itemProvider else { return }
        provider.loadDataRepresentation(forTypeIdentifier: "public.image") { [weak self] data, _ in
            guard let data = data, let image = Self.thumbnail(data) else {
                DispatchQueue.main.async { self?.failure() }
                return
            }
            DispatchQueue.main.async { self?.importPNG(image) }
        }
    }

    // ImageIO normalizes EXIF orientation and downsamples before full decoding.
    nonisolated static func thumbnail(_ data: Data) -> Data? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 2400]
        guard let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        return UIImage(cgImage: cg).pngData()
    }

    private func importPNG(_ png: Data) {
        browser.callAsyncJavaScript("await window.InkIOS.receive(bytes, 'image/png')",
                    arguments: ["bytes": png.base64EncodedString()], in: nil, in: .page) { [weak self] result in
            if case .failure = result { self?.failure() }
        }
    }

    private func export(_ name: String, writer: (URL) throws -> Void) throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let url = directory.appendingPathComponent(name)
        do { try writer(url) } catch {
            try? FileManager.default.removeItem(at: directory)
            throw error
        }
        if smoke {
            defer { try? FileManager.default.removeItem(at: directory) }
            if name.hasSuffix(".pdf") {
                guard let pdf = CGPDFDocument(url as CFURL), pdf.numberOfPages == 2,
                      let page = pdf.page(at: 1), abs(page.getBoxRect(.mediaBox).width - 595.28) < 1 else { return }
            } else if name.hasSuffix(".png") {
                guard let image = UIImage(contentsOfFile: url.path), image.size.width > 0 else { return }
            }
            verify(url.pathExtension)
            return
        }
        let share = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        share.popoverPresentationController?.sourceView = view
        share.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        share.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: directory) }
        present(share, animated: true)
    }

    private func showInfo() {
        let sheet = UIViewController()
        let text = UITextView()
        text.isEditable = false
        text.font = .preferredFont(forTextStyle: .body)
        text.textContainerInset = UIEdgeInsets(top: 32, left: 20, bottom: 32, right: 20)
        let policy = english ?
            "InkTrace · Privacy\n\nPhotos are processed locally. InkTrace has no accounts, tracking or photo uploads. Saving manually or enabling autosave in Projects stores the working photo and edits on this device. Autosave starts off. Turning it off keeps existing projects. Delete them individually in Projects. Temporary exports are removed when sharing finishes. Copies you save or send are managed by the destination app.\n\nLicenses" :
            "InkTrace · Gizlilik\n\nFotoğraflar cihazda işlenir. InkTrace hesap açmaz, takip yapmaz ve fotoğraf yüklemez. Projeler’den elle kaydettiğinde veya otomatik kaydı açtığında çalışma fotoğrafı ve düzenlemeler cihazda saklanır. Otomatik kayıt başlangıçta kapalıdır. Kapatmak eski kayıtları silmez. Projeler’den tek tek silebilirsin. Geçici çıktılar paylaşım bittiğinde silinir. Kaydettiğin veya gönderdiğin kopyaları hedef uygulamadan yönetebilirsin.\n\nLisanslar"
        let files = ["LICENSE","vendor/TEED-LICENSE.txt","vendor/ORT-LICENSE.txt","vendor/ThirdPartyNotices.txt"]
        text.text = ([policy] + files.compactMap { try? String(contentsOf: root.appendingPathComponent($0), encoding: .utf8) }).joined(separator: "\n\n")
        sheet.view = text
        sheet.sheetPresentationController?.prefersGrabberVisible = true
        present(sheet, animated: true)
    }

    private func record(_ text: String) {
        guard smoke, let name = ProcessInfo.processInfo.arguments.last,
              name.hasPrefix("smoke-"), name.hasSuffix(".txt"), !name.contains("/") else { return }
        let result = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent(name)
        try? text.write(to: result, atomically: true, encoding: .utf8)
    }

    private func verify(_ stage: String) {
        guard smoke else { return }
        verified.insert(stage)
        if verified.isSuperset(of: ["editor","png","svg","pdf"]) {
            record((engineName == "TEED" ? "PASS " : "Fallback ") + engineName)
        } else {
            record("Verified: " + verified.sorted().joined(separator: ", "))
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        #if DEBUG
        guard smoke else { return }
        record("Bundled page loaded")
        if ProcessInfo.processInfo.arguments.contains("--store") {
            captureStoreViews()
            return
        }
        let sample = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("sample.heic")
        guard let data = try? Data(contentsOf: sample), let png = Self.thumbnail(data) else {
            record("HEIC decoding failed")
            return
        }
        webView.callAsyncJavaScript("""
        const pause=()=>new Promise(resolve=>setTimeout(resolve,200))
        for(let n=0;n<250 && (!gray || busy);n++)await pause()
        if(!gray || busy || !window.InkIOS || w!==451)throw Error('init')
        const teed=!!prediction
        const id=crypto.randomUUID()
        const meta={id,updated:Date.now(),thumb:'test',width:w,height:h,realism:false}
        await projectStore.put(meta,{image:fixture})
        if(!(await projectStore.list()).some(item=>item.id===id))throw Error('project list')
        if((await projectStore.get(id.toUpperCase())).image!==fixture)throw Error('project read')
        await projectStore.remove(id)
        if(await projectStore.get(id)!==null || (await projectStore.list()).some(item=>item.id===id))throw Error('project delete')
        $('svg').click()
        $('realism').click()
        await InkIOS.receive(fixture,'image/png')
        if(sample || w<400 || h<250)throw Error('HEIC import')
        activate('compare',2)
        if(!realism() || new Set(traceMask).size<100)throw Error('tone')
        $('save').click()
        $('multiPrint').click()
        $('widths').value='8-9-10-11-12'
        const printing=$('printBtn').onclick()
        for(let n=0;n<50 && !$('confirmPrint');n++)await pause()
        $('confirmPrint').click()
        await printing
        window.webkit.messageHandlers.ink.postMessage({action:'tested',teed,reason:String(window.edgeFailure||'').slice(0,400)})
        """, arguments: ["fixture": png.base64EncodedString()], in: nil, in: .page) { result in
            if case .failure(let error) = result { self.record(String(describing: error)) }
        }
        #endif
    }

    #if DEBUG
    private func waitForCapture(_ index: Int, attempts: Int) {
        guard attempts > 0, let marker = ProcessInfo.processInfo.arguments.last,
              marker.hasPrefix("smoke-store-"), !marker.contains("/") else { return }
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let path = docs.appendingPathComponent("\(marker).\(index).done")
        if FileManager.default.fileExists(atPath: path.path) {
            browser.evaluateJavaScript("window.captureComplete(\(index))")
        } else {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
                self?.waitForCapture(index, attempts: attempts - 1)
            }
        }
    }

    // Exercise the same controls as a person using the bundled sample. Only
    // the simulator host captures the screen, including the system status bar.
    private func captureStoreViews() {
        browser.callAsyncJavaScript("""
        const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
        for(let n=0;n<300 && (!gray || busy);n++)await pause(200)
        if(!prediction)throw Error('TEED unavailable')
        $('gotIt').click()
        let index=0
        async function shot(bottom=false){
          window.scrollTo(0,bottom?document.body.scrollHeight:0)
          await pause(1100)
          await new Promise(resolve=>{
            window.captureComplete=value=>{if(value===index)resolve()}
            window.webkit.messageHandlers.ink.postMessage({action:'screen',index:++index})
          })
        }
        for(const language of ['tr','en']){
          $('lang').value=language
          translate()
          if(!realism())$('realism').click()
          split.value=48
          activate('compare',1)
          await shot()
          activate('compare',2)
          await shot()
          $('realism').click()
          for(let n=0;n<300 && busy;n++)await pause(200)
          activate('compare',2)
          await shot()
          activate('pen')
          $('plus').click()
          $('plus').click()
          chooseColor('#ff7848')
          await shot()
          $('fit').click()
          activate('compare',2)
          $('realism').click()
          $('printSettings').open=true
          $('multiPrint').click()
          await shot(true)
          $('multiPrint').click()
          $('printSettings').open=false
          chooseColor('#000000')
        }
        """, arguments: [:], in: nil, in: .page) { result in
            if case .failure(let error) = result { self.record(String(describing: error)) }
        }
    }
    #endif
}
