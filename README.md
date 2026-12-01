# FormMate

Chrome extension (Manifest V3). Design and roadmap: [docs/DESIGN.md](docs/DESIGN.md).

## Run

```
npm install
npm test
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick `dist/`.
A welcome tab opens on first install: add your details there, or use **Fill my profile with AI** and upload your resume (PDF). Click the FormMate toolbar icon to open the side panel.

After changing code, run `npm run build`, press reload on the extension card, then reload any open web pages.

## Privacy

Profile data stays on this device in the extension's own storage. It is not encrypted.
Nothing is sent over the network except when you use AI: **Save and load models** sends your key to the
provider, and **Generate** sends the question, your instructions and the profile sections marked "Allow AI use".
The API key is stored unencrypted on this computer. What you type into forms is saved locally for 30 days so it can be restored (turn off under **Drafts**).
AI answers are kept in a local history, which you can also turn off. FormMate runs on every http/https page to find forms, and puts
your details into a page only after you review them and click Fill. The page can then read them.
