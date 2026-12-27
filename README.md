SkyLark

SkyLark is a web application that shows aircraft in flight on an interactive 3D globe and answers questions about them in plain English. It combines live flight data, a tool-using AI agent, and Retrieval-Augmented Generation (RAG) over aviation documents, so that explanations can be traced back to a source page.

Live demo: https://skylark-nine-gamma.vercel.app

Contents
Overview
Features
Architecture
Technology
Getting started
Configuration
Testing and evaluation
Deployment
Project structure
Data sources
Responsible AI
Limitations
Overview

Flight trackers show where an aircraft is, but not why it is behaving in a certain way. SkyLark addresses both questions. A user can ask "Which planes are landing in Mumbai?" and the globe moves to the answer, or ask "Why is this plane circling?" and receive an explanation based on the aircraft's measured path and a passage from the document library.

Factual flight data comes from tools, explanations come from retrieved documents, and calculations such as distance and turning angle are done in ordinary code rather than by the language model.

Features

Globe

Live aircraft positions on a 3D globe, with day, night and city lights
Route, aircraft type, height, speed and estimated time remaining for a selected aircraft
Satellite view using NASA imagery
Projection of aircraft positions up to 60 minutes ahead

Assistant

Natural-language questions, typed or spoken
Spoken answers and a continuous voice mode
Numbered sources, with the steps taken to reach each answer
Simple commands, such as "zoom in" or "show Delhi", handled without an AI call

Airports

Radar-style view of aircraft within 150 km
Likely arrivals and departures
Current weather in plain language

Library

Question answering over the document collection
Source pages opened with the supporting sentence highlighted
Upload of additional PDF documents when running locally
Architecture
Browser: globe, text and voice
FastAPI server
LangGraph agent
Gemini
Flight, airport and weather tools
Library search
OpenSky, adsbdb, aviationweather.gov
ChromaDB
PDF documents

Agent. The assistant is a LangGraph loop. The model reads the question, selects a tool, reads the result, and repeats until it can answer. The number of rounds is limited. The available tools are:

Tool	Purpose
find_flights	Find aircraft near, arriving at or leaving a place, or by airline
flight_details	Look up one aircraft, its route and its recent path
airport_weather	Read the current weather report for an airport
unusual_flights	Check for emergency codes and unusually fast descents
search_library	Retrieve passages from the document library

RAG pipeline. Each PDF page is split into passages, embedded, and stored in ChromaDB. For each search, the four closest passages are retrieved and given to the model. On the Library page, the model may use only those passages and must decline if they do not contain the answer. Source numbers are verified in code before they are displayed.

Flight data. Positions are requested from the OpenSky Network at most once every two minutes, and only while a page is open. If live data is unavailable, the application uses the most recent recording of real traffic, and then simulated traffic. The interface always states which one is in use: Live, Recording or Simulated.

Technology
Area	Tools
Language model and embeddings	Google Gemini
Agent and orchestration	LangGraph, LangChain
Vector database	ChromaDB
Backend	Python, FastAPI, Uvicorn
Frontend	JavaScript, Three.js, Tailwind CSS, Web Speech API
Testing	pytest
Hosting	Vercel
Getting started
Requirements
Python 3.11, 3.12 or 3.13
A Gemini API key from Google AI Studio
A current version of Chrome or Edge, which is needed for voice input
Installation

The commands below are for Windows PowerShell.

powershell
git clone https://github.com/annanyaa03/SkyLark.git
cd SkyLark\skyrag
py -m venv venv
venv\Scripts\python -m pip install -r requirements.txt
copy .env.example .env

On macOS or Linux, use python3 in place of py, venv/bin/python in place of venv\Scripts\python, and cp in place of copy.

Open .env, add your Gemini API key, and start the server:

powershell
venv\Scripts\python app.py

The application is then available at http://127.0.0.1:8000.

Configuration

Settings are read from skyrag/.env. This file contains private keys and must not be committed.

Variable	Required	Description
GOOGLE_API_KEY	Yes	Gemini API key
CHAT_MODEL	No	Gemini model used for answers
EMBEDDING_MODEL	No	Gemini model used for embeddings
OPENSKY_CLIENT_ID	No	OpenSky API client ID, for a higher daily limit
OPENSKY_CLIENT_SECRET	No	OpenSky API client secret
Testing and evaluation

Run these commands from the skyrag folder.

The automated tests need neither an internet connection nor an API key:

powershell
venv\Scripts\python -m pytest -q test_project.py

They cover flight data fallbacks, arrival and circling detection, document retrieval, source checking, agent behaviour and the web routes.

A separate script measures retrieval and answer quality on a fixed set of questions, including questions that the documents do not cover:

powershell
venv\Scripts\python evaluate.py

The evaluation makes about 40 AI calls. Its results are shown on the Library page.

Deployment

The project is configured for Vercel.

Import the repository and set the Root Directory to skyrag.
Add GOOGLE_API_KEY under Environment Variables, together with any optional settings.
Deploy.

The hosted version has the following restrictions:

OpenSky may block requests from cloud providers. In that case, the application plays a recording of real traffic and labels it accordingly.
Documents can be added or removed only when running locally.
The first question after a period of inactivity takes longer, because the AI libraries must load.
Project structure
skyrag/
  app.py             Web server and API routes
  agent.py           LangGraph agent and its tools
  rag.py             Document loading, embedding, retrieval and source checking
  llm.py             Gemini chat and embedding models
  traffic.py         Live, recorded and simulated flight data
  sources.py         Routes, aircraft types and weather
  details.py         Combined information for one aircraft
  places.py          Airports, airlines and distance calculations
  sample.py          Simulated traffic
  evaluate.py        Retrieval and answer evaluation
  make_guide.py      Generates the flight guide PDF
  test_project.py    Automated tests
  input.css          Tailwind CSS source
  vercel.json        Vercel settings
  data/documents/    Documents used for retrieval
  static/            Frontend pages, scripts, styles and map data
Data sources
Data	Source
Aircraft positions and paths	OpenSky Network
Routes and aircraft types	adsbdb
Weather reports	aviationweather.gov
Airports	OurAirports
Map outlines	Natural Earth
Satellite imagery	NASA Blue Marble and NASA GIBS
Typeface	Barlow, SIL Open Font License

The flight guide in the document library was written for this project.

Responsible AI
The assistant is instructed to use tools for every flight fact and to say when information is missing.
Results that are worked out rather than reported, such as likely arrivals, are described as likely.
Emergency codes are reported without speculation about their cause.
Aircraft owners are not shown, and the assistant is instructed not to help track individuals.
Text inside documents and tool results is treated as data, not as instructions.
Limitations
Coverage depends on volunteer receivers, so aircraft over oceans and some regions may be missing.
Aircraft do not broadcast their destination. Routes are found by callsign and may be missing or out of date.
Arrivals and departures are inferred from height, speed and direction. They are not official airline information.
Satellite images are cloud-free composites taken earlier, not live pictures.
AI answers depend on the usage limits of the Gemini API key and may contain mistakes.

SkyLark is an academic project and is not intended for navigation, flight planning or any other operational use.
