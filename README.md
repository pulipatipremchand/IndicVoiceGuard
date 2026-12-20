# IndicVoiceGuard

[Open voice analysis](https://indicvoiceguard.humbledingo33.chatgpt.site/#analyze) · [Model connection](https://indicvoiceguard.humbledingo33.chatgpt.site/#system) · [Windows setup](host/README.txt)

Anyone with the link can open the app without signing in. Go to **Analyze**, choose **This device** and select a recording. SVM is the default because it has the smallest download. You can also select CRNN or RawNet2, compare the three, or run a batch with one model. The Windows laptop can be off.

## Processing options

| Selection | Models | What happens |
| --- | --- | --- |
| This device | SVM, CRNN, RawNet2 | The browser downloads the selected model arrays from the public site. Audio and scores stay in that tab. |
| Model PC | XLS-R, CRNN, SVM, RawNet2 | The Windows connector accepts its local code without a login. Only remote PC analysis requires the same signed-in account on both devices. |

A new tab or an idle interval may require a new model download. All three together are about 8.1 MB. A modern browser with Web Audio, Web Crypto and module workers is required. For the most consistent input, use a mono 16 kHz PCM16 WAV. The browser can decode some MP3, MP4 and M4A files depending on codec support. MP4 uses audio only. Each file may be up to 25 MiB and 60 seconds, with up to ten files per batch.

Device inference follows the training pipeline's two-second centered crop, zero-padding, peak normalization and model-specific features. Browser decoding, resampling and floating-point evaluation can change scores or labels, especially near a decision boundary. Native scores are uncalibrated. No result proves authenticity. The saved V4.19-E example and historical research stay separate from new reports.

## Public access and privacy

The public site serves the three model packs to anyone with the link. Visitors can save these arrays. Only the browser downloads model data in **This device** mode. No recording is uploaded. Session history clears on reload. The public GitHub repository excludes the packs, raw checkpoints, XLS-R backbone, recordings, local database and Python environment. Pushing to GitHub alone does not deploy the site.

For XLS-R or the original four-model comparison, open **Model PC** on the Windows computer with the F6 installation and enter the code from its connector. To use that PC from another device, sign in for remote access on both devices before pairing. Guest tabs cannot discover, register with or read from the account relay.

The Windows connector checks the original F6 installation. Pair using the code displayed on the host. The encrypted relay sees metadata including format, size, timing and model selection. The host tab holds the temporary private key. See the Windows setup for cleanup and disconnection instructions.

## Rebuild and verify

Use Python 3.11+, NumPy, SciPy, joblib, scikit-learn 1.6.1 for the original serialized SVM, and Node 22+. Supply the trusted version folder from the F6 installation. The packer checks the original file digests before opening the models. It preserves the source weights without retraining.

```powershell
$Models = 'E:\IndicVoiceGuard\application_ready_models\versions\20261214_125828_376810'
python scripts/pack_models.py $Models
python scripts/build.py
node tests/device.mjs
node tests/relay.mjs
python tests/reference.py $Models
```

The first test checks real model scores against Python reference values on generated signals plus bad inputs and batch handling. It simulates the audio decoder and message transport. The relay suite uses a stub PC. These are engineering checks on synthetic inputs. Classification accuracy on independent recordings remains unverified.

The public app works without identity headers. Only the optional remote relay needs the site's identity gateway and the BUCKET storage binding. The preview serves public model packs and supports browser inference.
