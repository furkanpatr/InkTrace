# InkTrace for iPhone

The iPhone app bundles the studio, model and runtime. No GitHub Pages connection is required. The system photo picker supplies the selected image. ImageIO normalizes its orientation and limits its long edge to 2400 pixels. PNG, SVG and A4 PDF files open in the iOS share sheet. Use Files to save a copy or Print for AirPrint. Saving manually or enabling autosave in Projects stores the working photo and edits on this device. Autosave starts off. Turning it off keeps existing projects. Delete them individually in Projects. Private project files in Application Support are excluded from backups. Check the print preview and measure the 5 cm bar on the physical print.

## Simulator

Use the **iOS Simulator** workflow in GitHub Actions or run these commands from the repository root on macOS with Xcode, an iPhone simulator runtime, Node.js and XcodeGen installed.

```sh
node ios/prepare.cjs
node ios/bridge.test.cjs
(cd ios && xcodegen generate)
bash ios/simulator.sh
```

The optional bridge test requires Chrome and the repository's npm development dependencies. It checks messages with a mock receiver. The macOS workflow uses only the sample cat. It checks initial processing, Realism tones, raster and vector export, and a two-page A4 document. The simulator ZIP contains a debug .app. It cannot be installed on a physical iPhone or submitted to TestFlight.

To run interactively, open ios/InkTrace.xcodeproj after generation. Regenerate Web with the Node script after changing the web editor. Generated files are excluded from Git. Keep the resource list explicit so local research photos and unpublished files never enter a build.

## Store screenshots

Run the iOS Simulator workflow manually to capture five screens each in Turkish and English. Push builds only capture them when the commit message includes `[store]`. The debug session uses the bundled Chelsea photo. The simulator exports JPEGs without transparency at 1320 × 2868. Download the InkTrace-Store artifact and review before submitting.

## Before distribution

- Confirm the bundle identifier and signing team in project.yml. Set the release version and build number, check the AppIcon catalog in the archive and sign using an enrolled Apple Developer team.
- Review privacy declarations and publish the support and privacy URLs. Confirm the actual distribution archive includes the notices and matches the data disclosures.
- Check on a physical iPhone with HEIC and rotated photos, offline launch, memory pressure, PNG transparency, SVG, Files and AirPrint. Verify size with a ruler at 100% scale. Check both Turkish and English and test VoiceOver.
- Verify TEED on device. The editor can fall back to classical outlines if the WebAssembly backend is unavailable.
- Add device screenshots, age rating and review information in App Store Connect. Test externally through TestFlight before release.
