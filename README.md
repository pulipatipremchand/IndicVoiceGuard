# IndicVoiceGuard

[Open IndicVoiceGuard](https://indicvoiceguard.humbledingo33.chatgpt.site) | [Connect your Windows PC](https://indicvoiceguard.humbledingo33.chatgpt.site/#system) | [Setup instructions](host/README.txt)

Sign in with the site owner’s ChatGPT account. You can browse the research and saved example while the model PC is offline. To run a new analysis, keep the model PC awake with the connector running and the paired browser tab active. Pushing to GitHub alone does not redeploy the site.

Private companion site for the F6 Windows application. A self-contained Worker serves the HTML, CSS, JavaScript and downloadable local connector. The Git repository contains the hosted code and the hashes of the verified F6 files. The model weights, personal audio, local database and Python environment stay on the model PC.

## Run

Use Python 3.10+ and Node 22+ to run the build and tests.

    python3 scripts/build.py
    node tests/relay.mjs

The Worker requires the BUCKET binding and the hosted user identity provided by the private site gateway. The preview serves the interface without a signed-in identity. No machine-learning backend is simulated in production.

## Pair

Follow host/README.txt. The console code is per process and is checked on the loopback connection. The website requests local network access only on the host computer during pairing. Remote job data and responses use Web Crypto with a fresh AES-GCM key for each request. The connected tab holds the temporary RSA-OAEP private key. File types, size, timing and selected model are visible to the relay. The connector must stay running and the signed-in host tab must stay active.

## Evidence

Research pages use saved aggregate results, including the original F4 archive. The saved model comparison is an example from the V4.19-E report, isolated from the current session. A disconnected site cannot produce new predictions. This is a research prototype, with no guarantee of independent accuracy or continuous availability.
