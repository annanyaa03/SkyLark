<div align="center">

# SkyLark

**Ask about any plane in the sky.**

An interactive 3D globe of live air traffic, with an AI assistant<br>
that finds aircraft, explains what they are doing, and shows its sources.

[![Python](https://img.shields.io/badge/Python-3.11%20to%203.13-1f4e5f?style=flat-square)](https://www.python.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-backend-1f4e5f?style=flat-square)](https://fastapi.tiangolo.com)
[![LangGraph](https://img.shields.io/badge/LangGraph-agent-1f4e5f?style=flat-square)](https://langchain-ai.github.io/langgraph/)
[![ChromaDB](https://img.shields.io/badge/ChromaDB-retrieval-1f4e5f?style=flat-square)](https://www.trychroma.com)
[![Gemini](https://img.shields.io/badge/Gemini-language%20model-1f4e5f?style=flat-square)](https://ai.google.dev)

[Live demo](https://skylark-nine-gamma.vercel.app) &nbsp;|&nbsp;
[How it works](#how-it-works) &nbsp;|&nbsp;
[Getting started](#getting-started) &nbsp;|&nbsp;
[Evaluation](#testing-and-evaluation) &nbsp;|&nbsp;
[Limitations](#limitations)

</div>

---

## About the project

Flight trackers are good at showing **where** an aircraft is. They are less helpful when someone wants to know **why** it is flying in circles, why it turned away from the airport, or why its route looks curved on the map. The answers exist in aviation documents, but most passengers would not know where to look.

SkyLark brings the two together. It places current air traffic on a globe that can be turned, zoomed and searched, and adds an assistant that understands ordinary questions. The assistant looks up the aircraft, reads the relevant documents, and replies in a few plain sentences. When it explains something, it gives the source, and one click opens the original page with the supporting sentence highlighted.

The guiding idea is that a language model should not be trusted to remember facts. In SkyLark, each part does the work it is suited to:

- **Tools** supply the facts about aircraft, airports and weather.
- **Documents** supply the explanations.
- **Ordinary code** does the arithmetic, such as distances, arrival times and turning angles.
- **The language model** understands the question, decides what to look up, and writes the answer.

<br>

## An example

> **Question:** Why is this plane flying in circles?

1. **The path is measured.** The application adds up how far the aircraft has turned along its recent path. A total of one and a half full turns or more counts as circling.
2. **The library is searched.** The assistant looks for passages about aircraft flying in circles and finds the section on holding patterns.
3. **The answer is written.** The reply combines both results, for example: *"It has made about six full turns, so it is likely waiting to land. Controllers use holding patterns when more planes arrive than the runway can take."*
4. **The source is shown.** A numbered marker links the explanation to the page it came from.

The word *likely* is deliberate. The assistant is instructed to say when something has been worked out rather than reported.

<br>

## Features

### Globe

The main page shows aircraft on a 3D globe with day, night and city lights. Selecting an aircraft opens its route, type, height, speed and estimated time remaining. The view can follow one aircraft, highlight a whole airline, switch to NASA satellite imagery, or show where every aircraft would be up to 60 minutes ahead if it kept its present course.

### Assistant

Questions can be typed or spoken, and answers can be read aloud. In voice mode, the assistant answers and then listens again, so a conversation can continue without the keyboard. Simple instructions such as *"zoom in"* or *"show Delhi"* are carried out at once, without using the language model.

### Airports

Each airport has a radar-style view of the aircraft within 150 km, a list of likely arrivals and departures, and the current weather report rewritten in plain language.

### Library

This page answers questions from the documents alone. If they do not contain the answer, it says so instead of guessing. When the project runs locally, further PDF files can be added.

<br>

## How it works

```mermaid
flowchart LR
    U["Browser<br>globe, text and voice"] --> A["FastAPI server"]
    A --> G["LangGraph agent"]
    G <--> M["Gemini"]
    G --> T["Flight, airport<br>and weather tools"]
    G --> R["Library search"]
    T --> D["OpenSky, adsbdb,<br>aviationweather.gov"]
    R --> C[("ChromaDB")]
    P["PDF documents"] --> C
```

### The agent

The assistant is built with [LangGraph](https://langchain-ai.github.io/langgraph/) as a loop. The model reads the question, chooses a tool, reads the result, and repeats until it has enough to answer. The number of rounds is limited, so the loop always ends.

| Tool | What it does |
|:---|:---|
| `find_flights` | Finds aircraft near, arriving at or leaving a place, or belonging to an airline |
| `flight_details` | Looks up one aircraft, its route and its recent path |
| `airport_weather` | Reads the latest weather report for an airport |
| `unusual_flights` | Checks for emergency codes and unusually fast descents |
| `search_library` | Retrieves passages from the document library |

The tools also control the globe. When the assistant finds aircraft landing in Mumbai, the tool moves the view there. The model never supplies coordinates, so it cannot send the globe to an invented position.

<sub>Source: [`agent.py`](skyrag/agent.py)</sub>

### Retrieval-Augmented Generation

Documents are prepared once and then searched for each question:

1. **Split.** Every PDF page is divided into short, overlapping passages. A passage never crosses a page boundary, so its page number is always correct.
2. **Embed.** Each passage is converted into a vector that represents its meaning.
3. **Store.** The vectors are kept in [ChromaDB](https://www.trychroma.com).
4. **Retrieve.** The question is embedded in the same way, and the four closest passages are selected.
5. **Answer.** The model writes a reply from those passages and cites them by number.
6. **Verify.** Code checks every citation. A number that does not match a retrieved passage is removed, and a sentence is highlighted only if it really appears in the source.

<sub>Source: [`rag.py`](skyrag/rag.py)</sub>

### Flight data

Aircraft positions come from the [OpenSky Network](https://opensky-network.org). They are requested at most once every two minutes, and only while someone has a page open. Between updates, each aircraft is moved forward using its last reported speed and direction.

Live services can fail, so there are two fallbacks. The interface always states which one is in use:

- **Live** means current data from OpenSky.
- **Recording** means real traffic saved earlier and played back.
- **Simulated** means generated traffic, used only when neither of the others is available.

Aircraft do not broadcast their destination, so routes are looked up by callsign. If a route does not fit the position of the aircraft, it is treated as unreliable and is not shown.

<sub>Source: [`traffic.py`](skyrag/traffic.py), [`sources.py`](skyrag/sources.py), [`details.py`](skyrag/details.py)</sub>

<br>

## Technology

| Area | Tools |
|:---|:---|
| Language model and embeddings | [Google Gemini](https://ai.google.dev) |
| Agent and orchestration | [LangGraph](https://langchain-ai.github.io/langgraph/), [LangChain](https://www.langchain.com) |
| Vector database | [ChromaDB](https://www.trychroma.com) |
| Backend | [Python](https://www.python.org), [FastAPI](https://fastapi.tiangolo.com) |
| Frontend | JavaScript, [Three.js](https://threejs.org), [Tailwind CSS](https://tailwindcss.com), Web Speech API |
| Testing | [pytest](https://pytest.org) |
| Hosting | [Vercel](https://vercel.com) |

<br>

## Getting started

### Requirements

- Python 3.11, 3.12 or 3.13
- A Gemini API key from [Google AI Studio](https://aistudio.google.com)
- Chrome or Edge, for voice input

### Installation

1. **Download the project.**

   ```powershell
   git clone https://github.com/annanyaa03/SkyLark.git
   cd SkyLark\skyrag
   ```

2. **Install the libraries** in a virtual environment.

   ```powershell
   py -m venv venv
   venv\Scripts\python -m pip install -r requirements.txt
   ```

3. **Create the settings file,** then open `.env` and add your Gemini API key.

   ```powershell
   copy .env.example .env
   ```

4. **Start the server** and open <http://127.0.0.1:8000>.

   ```powershell
   venv\Scripts\python app.py
   ```

<details>
<summary><b>Commands for macOS and Linux</b></summary>

<br>

```bash
git clone https://github.com/annanyaa03/SkyLark.git
cd SkyLark/skyrag
python3 -m venv venv
venv/bin/python -m pip install -r requirements.txt
cp .env.example .env
venv/bin/python app.py
```

</details>

### Configuration

Settings are read from `skyrag/.env`. This file holds private keys and must never be committed.

| Variable | Required | Purpose |
|:---|:---:|:---|
| `GOOGLE_API_KEY` | Yes | Access to Gemini |
| `CHAT_MODEL` | No | Model used to write answers |
| `EMBEDDING_MODEL` | No | Model used to embed documents and questions |
| `OPENSKY_CLIENT_ID` | No | OpenSky account, for a higher daily limit |
| `OPENSKY_CLIENT_SECRET` | No | Secret for the OpenSky account |

<br>

## Testing and evaluation

Run both commands from the `skyrag` folder.

**Automated tests** check the parts of the system that must behave predictably: the data fallbacks, the detection of arrivals and circling, document retrieval, citation checking, the limits on the agent, and the web routes. They need no internet connection and no API key.

```powershell
venv\Scripts\python -m pytest -q test_project.py
```

**The evaluation** measures the quality of the answers. It asks a fixed set of questions, including some that the documents deliberately do not cover, and compares the answers given with and without retrieval. It makes about 40 calls to Gemini, and the results appear on the Library page.

```powershell
venv\Scripts\python evaluate.py
```

<sub>Source: [`test_project.py`](skyrag/test_project.py), [`evaluate.py`](skyrag/evaluate.py)</sub>

<br>

## Deployment

The project includes a [configuration for Vercel](skyrag/vercel.json).

1. Import the repository and set the **Root Directory** to `skyrag`.
2. Add `GOOGLE_API_KEY` under **Environment Variables**, with any optional settings.
3. Deploy.

The hosted version differs from a local copy in three ways:

- OpenSky may block requests from cloud providers. The site then plays a recording of real traffic and labels it as one.
- Documents can be added or removed only in a local copy.
- The first question after a quiet period takes longer, because the AI libraries have to load.

<br>

## Project structure

```text
SkyLark/
├── README.md
└── skyrag/
    ├── app.py               Web server and API routes
    ├── agent.py             LangGraph agent and its tools
    ├── rag.py               Embedding, retrieval and citation checking
    ├── llm.py               Connection to Gemini
    ├── traffic.py           Live, recorded and simulated traffic
    ├── sources.py           Routes, aircraft types and weather
    ├── details.py           Combined information for one aircraft
    ├── places.py            Airports, airlines and distances
    ├── sample.py            Simulated traffic
    ├── evaluate.py          Evaluation of retrieval and answers
    ├── make_guide.py        Generates the flight guide PDF
    ├── test_project.py      Automated tests
    ├── data/
    │   └── documents/       PDF files used for retrieval
    └── static/              Pages, scripts, styles and map data
```

<br>

## Responsible use of AI

SkyLark reports on real aircraft with real people on board, so its behaviour was planned with care.

- **Honesty about doubt.** Arrivals and explanations that have been worked out are described as likely. Missing information is reported as missing.
- **No speculation.** An emergency code is reported as a code. The assistant is instructed not to guess what happened.
- **Privacy.** The owners of aircraft are not shown, and the assistant is instructed not to help anyone follow a particular person.
- **Resistance to manipulation.** Text inside documents and tool results is treated as information, never as instructions.

<br>

## Limitations

- Coverage depends on volunteer receivers, so aircraft over oceans and in some regions may be missing.
- Routes are matched by callsign and can be absent or out of date.
- Arrivals and departures are inferred from height, speed and direction. They are not official airline information.
- Satellite images are cloud-free composites taken earlier. They are not live pictures.
- Answers depend on the usage limits of the Gemini API key and can contain mistakes.

<br>

## Acknowledgements

SkyLark relies on data made available by the following organisations and projects:

| Data | Provider |
|:---|:---|
| Aircraft positions and paths | [OpenSky Network](https://opensky-network.org) |
| Routes and aircraft types | [adsbdb](https://www.adsbdb.com) |
| Weather reports | [Aviation Weather Center](https://aviationweather.gov) |
| Airports | [OurAirports](https://ourairports.com) |
| Map outlines | [Natural Earth](https://www.naturalearthdata.com) |
| Satellite imagery | [NASA GIBS](https://www.earthdata.nasa.gov/gibs) and NASA Blue Marble |
| Typeface | [Barlow](https://github.com/jpt/barlow), SIL Open Font License |

The flight guide in the document library was written for this project.

---

<div align="center">

SkyLark is an academic project.<br>
It is not intended for navigation, flight planning or any other operational use.

[Back to top](#skylark)

</div>
