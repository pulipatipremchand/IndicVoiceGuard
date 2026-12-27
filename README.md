# IndicVoiceGuard

[Open voice analysis](https://indicvoiceguard.humbledingo33.chatgpt.site/#analyze) · [Model connection](https://indicvoiceguard.humbledingo33.chatgpt.site/#system) · [Windows setup](host/README.txt)

Anyone with the link can open the app without signing in. Go to **Analyze**, choose **This device** and select a recording. SVM is the default because it has the smallest download. Choose **XLS-R** for the optional larger model. For a four-model comparison, select **Compare models** and tick **Include XLS-R**. All four are available for single-file and batch analysis. The Windows laptop can be off.

## Processing options

| Selection | Models | What happens |
| --- | --- | --- |
| This device | SVM, CRNN, RawNet2, XLS-R (16-bit encoder) | The browser downloads the selected model arrays from the public site. Audio and scores stay in that tab. |
| Model PC | XLS-R, CRNN, SVM, RawNet2 | The Windows connector accepts its local code without a login. Only remote PC analysis requires the same signed-in account on both devices. |

The three small models total about 8.1 MB. The optional XLS-R download is about 634 MB. Use Wi-Fi and keep this tab open. The browser verifies each part before use and may cache it locally for future sessions. Incognito mode, browser storage limits or clearing site data may cause a new download. Choose **Stop analysis** to interrupt it. A WebAssembly SIMD-capable browser is needed for XLS-R. A device with limited memory may struggle with this model. A modern browser with Web Audio, Web Crypto and module workers is required. For the most consistent input, use a mono 16 kHz PCM16 WAV. The browser can decode some MP3, MP4 and M4A files depending on codec support. MP4 uses audio only. Each file may be up to 25 MiB and 60 seconds, with up to ten files per batch.

Device inference follows the training pipeline's two-second centered crop, zero-padding, peak normalization and model-specific features. Browser decoding, resampling and floating-point evaluation can change scores or labels, especially near a decision boundary. Native scores are uncalibrated. No result proves authenticity. The saved V4.19-E example and historical research stay separate from new reports.

## Public access and privacy

The public site serves the four model packs to anyone with the link. Visitors can save these arrays. Only the browser downloads model data in **This device** mode. No recording is uploaded. Session history clears on reload. The public GitHub repository excludes the packs, raw checkpoints, XLS-R backbone, recordings, local database and Python environment. Pushing to GitHub alone does not deploy the site.

For the original full-precision XLS-R model, open **Model PC** on the Windows computer with the F6 installation and enter the code from its connector. To use that PC from another device, sign in for remote access on both devices before pairing. Guest tabs cannot discover, register with or read from the account relay.

The Windows connector checks the original F6 installation. Pair using the code displayed on the host. The encrypted relay sees metadata including format, size, timing and model selection. The host tab holds the temporary private key. See the Windows setup for cleanup and disconnection instructions.

## Browser XLS-R

The original F6 classifier and training normalization stay in float32. The 24-layer [Meta XLS-R 300M](https://huggingface.co/facebook/wav2vec2-xls-r-300m/tree/656257b452c5af85933386c5bd492d269f7db5ef) encoder uses half-precision matrices, float32 biases and normalization, and float32 SIMD accumulation. [Encoder license and modifications](web/xlsr-license.txt). Audio is reduced to 16 kHz mono and the same two-second centered crop used on the PC. The browser pools 99 frames into 2,048 values using the mean and population standard deviation. A web worker runs inference on this device.

The [CPU verification](https://github.com/pulipatipremchand/IndicVoiceGuard/actions/runs/50645565644) reproduced the F6 state fingerprint using the public upstream checkpoint. Three generated signals yielded the same labels for both candidates. The maximum absolute change in the classifier logit was 0.18975 for 8-bit matrices and below 0.00034 for 16-bit matrices. The local engineering check used a tolerance of 0.15 and required exact label agreement on these fixtures. These signals were for numerical debugging only. No detection accuracy has been established by this test. All three received the genuine label, even though they were artificial nonspeech. Use speech recordings for detection and treat each result as an estimate.

## Rebuild and verify

Use Python 3.11+, NumPy, SciPy, joblib, scikit-learn 1.6.1 for the original serialized SVM, and Node 22+. Supply the trusted version folder from the F6 installation. The packer checks the original file digests before opening the models. It preserves the source weights without retraining.

```powershell
$Models = 'E:\IndicVoiceGuard\application_ready_models\versions\20261214_125828_376810'
python scripts/pack_models.py $Models
python scripts/build.py
node tests/device.mjs
node tests/relay.mjs
node tests/xlsr.mjs
python tests/reference.py $Models
```

The first test checks real model scores against Python reference values on generated signals plus bad inputs and batch handling. It simulates the audio decoder and message transport. The relay suite uses a stub PC. These are engineering checks on synthetic inputs. Classification accuracy on independent recordings remains unverified.

The default hosted app is public. The site stores encoder objects in BUCKET under `encoder/v1/<sha256>`, separately from authenticated relay data. The final deployment only reads these objects. The manifest has a per-part checksum and an overall checksum pinned in the browser. The checked-in source contains no model binaries.

To reproduce the encoder using the verified F6 file, install NumPy and safetensors, then run `python scripts/pack_encoder.py path/to/model.safetensors packs/encoder 16`. Check the result against `web/encoder.json`. The local preview can serve matching blocks from this directory. For another host, provision the same blocks under the keys above using the storage owner's tools. The production server exposes no upload endpoint for model data.

To rerun the numerical comparison, use the XLS-R reference workflow and extract its generated vector artifact. Run `python tests/check_xlsr.py F6_MODEL_FOLDER EXTRACTED_ARTIFACT_FOLDER` locally. The classifier stays outside the workflow. The hosted verification uses the public model data and generated waveforms only.

## Experimental full recording scan

Quick check remains the original center crop. Select **Scan full recording** in Analyze to review the decoded signal in two-second windows. The start advances by one second and the last window ends exactly at the recording boundary. A 60-second file has 59 windows. Short clips use the existing padding. For each window the app measures level before normalization, skips RMS below 0.0001 and warns when more than 1% of samples reach 0.999 absolute amplitude. These are quality heuristics. They do not detect speech.

The browser reuses model weights and loads each XLS-R layer once per recording. Model PC mode sends each usable window as mono 16 kHz PCM16 to the selected PC sequentially. Stop interrupts the browser worker or ends a PC scan after its current request. Browser decoding and PCM conversion can affect results.

Review timestamps, jump to audio in the active report, or export window scores as CSV or JSON. A flag means one or more models labeled that window synthetic. Nearby windows overlap, and more tests increase opportunities for false alarms. Window counts do not measure the fraction of manipulated audio. No file-level probability is inferred. Existing research metrics apply to their original evaluation protocol. Validate this mode separately with labeled recordings and known edit times before drawing conclusions.
