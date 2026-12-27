# SkyLark

Ask about any plane in the sky. SkyLark shows planes on a 3D globe, finds the ones you ask about, and explains what they are doing with a source from real documents.

A student project. Planes can be late, missing or wrong on the map. It is not for real flying.

## Run it

Windows commands. On Mac or Linux, use `python3` in place of `py`.

1. Install Python 3.11, 3.12 or 3.13 and open a terminal in the folder that holds `SkyLark.py`.
2. Run `py SkyLark.py`. It creates or updates the `skyrag` folder, which keeps its old name, your key and your libraries. It then installs the libraries and runs the tests. If a `runwayrag` folder with your Gemini key is beside it, the key is copied from there.
3. If there was no key to copy, open `.env` and paste in your own key from Google AI Studio. Never share this file.
4. Run `py SkyLark.py start`, then open http://127.0.0.1:8000 in Chrome.

For the test scores on the Library page, run `py SkyLark.py evaluate`. It makes about 40 AI calls. Add `--pause 10` if you reach a usage limit.

## How it works

**The assistant (`agent.py`)** is a LangGraph loop. Gemini reads the question, chooses a tool, reads the result, and repeats until it can answer, five times at most. The tools are: find planes, look up one flight, read airport weather, check for unusual signals, and search the library. The tools also move the globe, so the AI never sends coordinates itself.

**RAG (`rag.py`)** loads the PDFs in `data/documents`, splits each page into passages, turns them into embeddings and stores them in ChromaDB. The closest four passages are found by meaning. The answer may use only those, and each source number is checked in code. You can add your own PDFs on the Library page.

**Planes (`traffic.py`)** come from the OpenSky Network, once every two minutes and only while a page is open. If that fails, the site plays back the last real traffic it saved. If there is none, it shows simulated planes. The page always says which one you are seeing.

**Ordinary code, not AI,** works out distances, time left, likely arrivals, and whether a plane is circling. A route that does not match the plane's position is not shown.

## Where the data comes from

| Data | Source |
|---|---|
| Planes and paths | OpenSky Network |
| Routes and aircraft types | adsbdb. Looked up one at a time and not stored, because the route data may not be copied into other databases |
| Weather | aviationweather.gov |
| Airports | OurAirports |
| Map | Natural Earth |
| Font | Barlow, under the SIL Open Font License |
| Flight guide | Written for this project by `make_guide.py` |

OpenSky allows 400 credits a day without an account, which is about three hours with a page open. A free account allows 4,000: put its client ID and secret in `.env`.

## Syllabus topics

| Day | Where |
|---|---|
| 1. Transformers | The models behind Gemini and the embeddings |
| 2. Prompting, JSON output, APIs | `llm.py`, and the prompts in `rag.py` and `agent.py` |
| 3. RAG, embeddings, ChromaDB, evaluation | `rag.py`, `evaluate.py`, the Library page |
| 4. Agents, tool calling, LangGraph, responsible AI | `agent.py` |

## Responsible AI

- Every plane fact comes from a tool, and every explanation shows its source.
- It says "likely" when it works something out, and "unknown" when data is missing.
- It does not guess what an emergency code means for a real flight.
- It does not show who owns a plane, and it will not help follow a person.

## A two-minute demo

1. On the first page, turn the globe and select a plane.
2. Ask "Which planes are landing in Mumbai?" The globe flies there.
3. Select a plane to see its route and time left. Press "Follow this plane", or press the airline name to light up all of its planes.
4. Drag "Look ahead" to see where every plane will be in up to 60 minutes if it keeps going straight.
5. Ask "Why do planes fly in circles?" and press the source number. Open it to see the sentence highlighted.
6. Ask "How much luggage can I take?" on the Library page. It says that the documents do not cover it.

## Terrain

Press **Terrain** on the landing page, tick **Terrain** on the Globe page, or say "satellite view" there. The picture of the whole Earth is NASA's Blue Marble (`static/earth.jpg`). When you zoom in, a sharper picture of that area comes from NASA GIBS, which needs the internet. These are cloud-free pictures made earlier, not live ones, and they do not show streets or buildings.

## Satellites

Press **Satellites** on the landing page or at the top of the globe to see satellites in place of planes, and **Planes** to go back. You can also say "show satellites", "show planes" or "show ISS". The orbits come from CelesTrak (`satellites.py`), and the SGP4 formula turns them into positions, so they are calculated and not seen live. Orbits are downloaded once or twice a day at most, as CelesTrak asks, and kept in `data/satellites.json`. Starlink is a sample of 300. The assistant can answer "Where is the ISS?" and "Which satellites are above Mumbai?"

## Hand control

Press **Use your hand** on the landing page, or **Control with your hand** on the Globe page. Open hand: turn. Pinch and move up or down: zoom. Closed hand: stop. The hand is found inside the browser with MediaPipe, and the camera pictures are not saved or sent anywhere. The first start downloads about 17 MB.

## Voice mode

Press **Speak** (or the V key on the Globe page) and talk. SkyLark answers aloud and then listens again. Say "stop" to finish.

These orders work at once, without the AI: "zoom in", "zoom out", "show Delhi", "show IndiGo 2341", "follow this plane", "stop following", "look ahead 30 minutes", "back to now", "show all planes", "satellite view", "normal map" and "close".

Speech needs Chrome or Edge, a microphone and the internet. The browser may send the audio to its maker to turn it into text. In Chrome, that is Google.

## Known limits

- Free receivers do not cover oceans and some regions, so planes are missing there.
- Planes do not broadcast where they are going. Routes are found by callsign and can be missing or old.
- Arrivals and departures are worked out from height and direction, so they are likely, not certain.
- Test answers are marked by key words. Check a few in `results_detail.json` by hand.

## Putting it on Vercel

Set the Root Directory to `skyrag` and add `GOOGLE_API_KEY` under Environment Variables. Vercel has some limits that your own computer does not:

- OpenSky may block cloud hosts such as Vercel. The website then plays the recording in `data/last_traffic.json` and says "Recording". Run the website on your own computer before you push, so that the recording is recent.
- Documents can only be added or removed on your own computer.
- The first question after a quiet period is slower, because the AI libraries have to load.
