# InkTrace

[**Try the live demo**](https://furkanpatr.github.io/InkTrace/) · [Türkçe](README.tr.md)

Turn a photo into a tattoo stencil in your browser. The downloaded app runs offline, with no account, API key or server. Image processing happens on the device. Works best with clear, high-contrast subjects. Review fine details before transferring a design.

## iPhone

The [iOS simulator project](ios/README.md) bundles the offline studio. It is not yet distributed through TestFlight or the App Store. [Privacy](https://furkanpatr.github.io/InkTrace/privacy.html#en) · [Support](https://furkanpatr.github.io/InkTrace/support.html#en)

## Start

Download and extract the repository, then open **index.html** in a recent desktop Chrome or Edge browser. Keep the vendor folder alongside it. Select **English** in the header. No build or installation is required.

1. Drop a JPEG, PNG or WebP (up to 20 MB). Crop before drawing. Press Crop again or Esc to cancel. Undo restores the previous crop and manual edits. Reset restores the imported image and defaults.
2. Compare TEED with classic contours by toggling TEED AI. High detail raises the model input limit from 768 to 1536 pixels on the long edge. It uses more memory. The working image is limited to 2400 pixels per side and 4 megapixels.
3. **Keep fine ink** automatically activates on sparse dark drawings with white backgrounds. It preserves original strokes on white backgrounds. On photos it keeps TEED or classic contours active and looks for thin strokes with lighter pixels on both sides. Skin separation remains available with TEED. Set smoothing to zero to keep even isolated dots. Adjust line width, detail, smoothing, short gap linking and optional dot shading. In fine ink mode, **Complete curves** also connects interrupted arcs on small shapes. Disable it to preserve intentional openings. Trace around the subject with **Lasso** to clear the surrounding stencil. Use the pen, eraser, undo and redo to refine it. The original photo stays intact.
4. Mirror if required. Purple is a preview only. Pick a preset or custom pen color. Export your drawing as PNG (white or transparent background) or SVG (vector paths following the pixel grid, not editable centerlines).
5. Choose a width in centimetres and use **Print / PDF**. Each A4 sheet holds 18 × 27 cm of artwork. Print at 100%, disable headers and footers, and check the scale with a ruler. Align tiles using the marks. Maximum 100 pages. PNG pixel dimensions do not set physical print size.
   - Under **Print & transparency**, enable **Multiple copies or sizes**. Enter widths in cm separated by dashes, e.g. **8-9-10-11-12**. Repeat a width for copies (**8-8-10**). Up to 100 copies share A4 sheets where space permits. Oversized copies use separate tiles.

Saving manually or enabling autosave in Projects stores the working photo and edits on this device. Autosave starts off. Turning it off keeps existing projects. Delete them individually in Projects. Reopen a thumbnail to continue. Reset asks for confirmation when there are edits. Check the A4 preview and measure the 5 cm bar after printing. Clearing site data or private browsing can erase projects. Keep separate exports. Only use images you have permission to process and share.

## Realism · Black & grey

Enable **Realism** to adjust fine detail, shading and edge fade. Processing uses the original photo on your device and cannot reconstruct missing details. Background reduction compares border and centre colours. If it removes part of the subject, turn it off and use the lasso. Export to PNG or Print / PDF. Switch Realism off for SVG and line repair.

Realism follows hair and fur direction, smooths noise in shadows and simplifies texture for smaller prints. Preview and PNG use the first width in a batch. Each printed size uses its own detail level, selected by the nearest whole centimetre from 3 to 16 cm. Actual print dimensions stay exact. Pen and eraser edits apply to every size.

## Trace over the photo

Select **Pen** or **Eraser** to see the photo beneath the strokes at 25% opacity. Increase **Reference** for a clearer photo or set it to zero to hide it. Both tools share this setting. Select **Stencil** to review the result alone. The reference never appears in PNG, SVG or print output.

## Automatic style and cleanup

When broad, out-of-focus side regions are detected, the style estimate uses the sharper interior. **Clean background** reduces striped clothing and detached marks near the frame. Check the result if the tattoo reaches an edge or the background is also sharp. You can disable cleanup and use **Crop** or **Lasso**.

When you load a photo, **Tattoo style** shows a preset suggested locally from stroke density, symmetry, fill and texture. Cropping can change the suggestion. White-background drawings retain their own processing path.

Under **More settings**, **Clean background** reduces disconnected marks near the edges. **Reduce skin shadows** filters out shadow traces without dark strokes nearby. It skips dotwork to preserve individual dots. Turn either off if details disappear. Selecting a manual preset turns both off. Choose **Standard** for the previous initial view.

## Ink separation for photographs

Crop to the tattoo with a small margin of bare skin, keep TEED enabled and choose a tattoo style. **Separate ink from skin** starts on for the ten tattoo profiles. It starts off for Standard and Bold outline. Toggle it to compare with the original edge extraction. For scans and white backgrounds use **Keep fine ink**, which bypasses photo separation.

The filter compares brightness and color with nearby pixels on opposite sides of each stroke. It estimates solid fills for blackwork and tribal, follows dark strokes for lettering and looks for local dark spots in dotwork. A width of 1 px keeps extracted pigment at its detected width. Increasing it expands the mask. Inspect highlights, dark backgrounds, hair and colored ink before printing. This is a local estimate and can mistake texture for pigment or miss faint details.

## Style and repair

Choose a **Tattoo style** as a starting point. Fine line, portrait, botanical and animal presets pick up fainter strokes. Geometric prioritizes straight edges. Blackwork and tribal limit linking to preserve negative space. Mandala, lettering and dotwork keep isolated dots. **Keep dots** is available in fine ink mode. Dotwork starts with automatic linking off.

- **Repair strength** considers straight gaps of up to 1, 3 or 5 pixels for light, balanced or strong. Light disables curve completion. Check intentional openings when using strong.
- **Mark possible gaps** circles nearby facing tips in red. It works best on thin lines and may miss openings or flag deliberate gaps.
- **Highlight repairs** shows added ink in green. Neither overlay appears in downloads or prints.
- To fix just one area, turn off automatic linking, select **Repair area** and drag a rectangle around the gap. Only compatible pixels inside the selection are added. Use Undo and Redo to compare.

## Development

`node style-cases.cjs` reports three synthetic checks per style for ten styles. The test suite repeats the probes on rotated inputs. These checks measure ink and blank pixels at selected coordinates, not tattoo photo accuracy.

Use Node.js 22 or 24 and installed Chrome. Run `npm ci` then `npm test`. Set `BROWSER_CHANNEL=msedge` to use Edge. The browser tests run offline and cover import, responsive layout, drawing, export, A4 PDF page count and fallback when workers fail. They do not validate physical output.

## License and credits

Original application code is [MIT licensed](LICENSE). Keep third-party notices with distributions.

- [TEED ONNX by Shaboomi](https://huggingface.co/Shaboomi/teed-onnx/tree/21b62020eba372c54ef1d9c07f9a3eb8adc364ab), based on [TEED by Xavier Soria Poma et al.](https://github.com/xavysp/TEED). [MIT notice](vendor/TEED-LICENSE.txt).
- [ONNX Runtime Web 1.22.0](https://github.com/microsoft/onnxruntime/tree/v1.22.0) by Microsoft. [MIT notice](vendor/ORT-LICENSE.txt) and [third-party notices](vendor/ThirdPartyNotices.txt). The runtime, WebAssembly and model are bundled in vendor/offline.js for local use.
- [Chelsea](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.chelsea) by Stefan van der Walt, CC0, included in chelsea.png and demo.js.
