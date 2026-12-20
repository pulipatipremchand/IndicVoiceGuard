# IndicVoiceGuard

[Open voice analysis](https://indicvoiceguard.humbledingo33.chatgpt.site/#analyze) · [Model connection](https://indicvoiceguard.humbledingo33.chatgpt.site/#system) · [Windows setup](host/README.txt)

The source is public. The running site requires the owner's ChatGPT account. Go to **Analyze**, choose **This device** and select a recording. SVM is the default because it has the smallest download. You can also select CRNN or RawNet2, compare the three, or run a batch with one model. The Windows laptop can be off.

## Processing options

| Selection | Models | What happens |
| --- | --- | --- |
| This device | SVM, CRNN, RawNet2 | The signed-in browser downloads the selected model arrays from the private site. Audio and scores stay in that tab. |
| Model PC | XLS-R, CRNN, SVM, RawNet2 | The paired F6 computer processes audio and returns scores. Leave the computer awake, the connector running and the paired tab active. |

A new tab or an idle interval may require a new model download. All three together are about 8.1 MB. A modern browser with Web Audio, Web Crypto and module workers is required. For the most consistent input, use a mono 16 kHz PCM16 WAV. The browser can decode some MP3, MP4 and M4A files depending on codec support. MP4 uses audio only. Each file may be up to 25 MiB and 60 seconds, with up to ten files per batch.

Device inference follows the training pipeline's two-second centered crop, zero-padding, peak normalization and model-specific features. Browser decoding, resampling and floating-point evaluation can change scores or labels, especially near a decision boundary. Native scores are uncalibrated. No result proves authenticity. The saved V4.19-E example and historical research stay separate from new reports.

## Private deployment

The private site distributes three model packs to its signed-in user. Keep the audience restricted. Anyone with access to a model pack can retain it. The public GitHub source excludes those packs, the raw checkpoints, the XLS-R backbone, recordings, local database and Windows environment. Keep the built Worker archive private. Pushing to GitHub alone does not deploy it.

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

The application Worker needs the private site's identity gateway and the BUCKET storage binding. The local preview shows the interface without a signed-in identity. Protected model downloads and PC pairing require the private deployment.
