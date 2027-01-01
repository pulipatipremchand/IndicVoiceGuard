IndicVoiceGuard | Connect your model PC

1. Extract all files together outside E:\IndicVoiceGuard.
2. Run Connect_PC.cmd on the Windows machine with the original F6 or updated 14.7 install.
3. Open https://indicvoiceguard.humbledingo33.chatgpt.site/#system
   in Microsoft Edge on this PC. Enter the 20-character private code from the
   connector window. Allow local network access for this site when prompted.
   Keep the code private and never enter it on a different site.
4. Leave the PC awake, the connector running and this tab open.
   Local pairing on this PC needs no ChatGPT account. For the optional
   remote relay only, sign in to the same account on both devices before
   entering the code on your host PC. Never give the code to a remote user.
   To stop, click Disconnect in the host tab and press Ctrl+C in the console.
   A reload or browser restart may require pairing again. Keep this tab active
   during analysis. Sleeping tabs can delay or stop requests.

The connector checks F6 files before using the local CPU backend. It accepts
only local connections from the named site with the current console code.
No model files are uploaded. Keep the firewall enabled. No port forwarding is
required. Remote files and results travel through the encrypted relay.
The relay sees file types, request size, model choice and timing. Use only
authorized recordings. Inputs are removed when processing completes. Cleanup
of abandoned transfers runs on subsequent PC activity after 30 minutes.
The app does not provide guaranteed continuous inference when the PC is off.

If you cannot run the shortcut, open PowerShell in the extracted folder.
& "E:\IndicVoiceGuard\application\backend\.venv\Scripts\python.exe" -B ".\connect.py" "E:\IndicVoiceGuard"

