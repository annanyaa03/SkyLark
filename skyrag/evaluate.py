"""Tests the document search and saves results.json for the Library page.

python evaluate.py               about 40 AI calls, several minutes
python evaluate.py --pause 10    wait longer between calls if you reach a usage limit
"""
import argparse
import json
import time

import rag

# Question, page of the Flight Guide that answers it, and word groups. A correct answer has a word from every group.
# None means that the guide does not cover it, so the correct behaviour is to say so.
QUESTIONS = [
    ("Why would a plane fly in circles near an airport?", 1, [["hold"]]),
    ("How long does one lap of a holding pattern take?", 1, [["four", "4"]]),
    ("Is a go-around dangerous?", 1, [["normal", "safe"]]),
    ("How far from the airport does a plane start to come down?", 2, [["150"], ["250"]]),
    ("How high do airliners cruise?", 2, [["30,000", "30000"], ["40,000", "40000"]]),
    ("Which way do jet streams blow?", 3, [["west"], ["east"]]),
    ("Why do flight routes look curved on a map?", 3, [["great circle", "shortest", "round"]]),
    ("What does the code 7700 mean?", 4, [["emergency"]]),
    ("What does the code 7600 mean?", 4, [["radio"]]),
    ("What height do pilots descend to if cabin pressure is lost?", 4, [["10,000", "10000"]]),
    ("When is fog likely at an airport?", 5, [["dew"]]),
    ("Do pilots fly through thunderstorms?", 5, [["no", "not", "around", "avoid"]]),
    ("Why would a plane land at a different airport?", 6, [["weather", "runway", "medical", "fuel", "technical"]]),
    ("Do planes broadcast where they are going?", 6, [["no", "not"]]),
    ("What is IndiGo's three-letter code?", 7, [["igo"]]),
    ("What are the white lines behind planes?", 7, [["contrail"]]),
    ("What does runway 27 mean?", 8, [["270", "west"]]),
    ("How much luggage can I take on board?", None, []),
    ("What does a pilot earn?", None, []),
    ("Which airline has the best food?", None, []),
]


def is_correct(reply, page, groups):
    if page is None:
        return not reply["found"]
    text = reply["answer"].lower()
    return reply["found"] and all(any(word in text for word in group) for group in groups)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--pause", type=float, default=4, help="seconds between AI calls")
    pause = parser.parse_args().pause
    found = right = cited = plain = 0
    details, covered = [], sum(page is not None for _, page, _ in QUESTIONS)
    try:
        for question, page, groups in QUESTIONS:
            with_rag = rag.answer(question)
            time.sleep(pause)
            without = rag.answer_without_rag(question)
            time.sleep(pause)
            here = lambda items: any(s["document"] == "flight-guide.pdf" and s["page"] == page for s in items)
            found, cited = found + here(with_rag["searched"]), cited + here(with_rag["sources"])
            ok, ok_plain = is_correct(with_rag, page, groups), is_correct(without, page, groups)
            right, plain = right + ok, plain + ok_plain
            details.append({"question": question, "page": page, "with_rag": with_rag, "correct": ok, "without_rag": without, "correct_without": ok_plain})
            print("ok   " if ok else "WRONG", question)
    except Exception as e:
        raise SystemExit(f"Stopped, nothing saved: {e}\nIf this is a usage limit, wait and try again with --pause 10.")
    table = [["Correct page found in the top 4", f"{found} of {covered}", "Not used"], ["Correct answers", f"{right} of {len(QUESTIONS)}", f"{plain} of {len(QUESTIONS)}"], ["Cited the correct page", f"{cited} of {covered}", "None"]]
    with open("results.json", "w", encoding="utf-8") as f:
        json.dump(table, f, indent=2)
    with open("results_detail.json", "w", encoding="utf-8") as f:
        json.dump(details, f, indent=2)
    for row in table:
        print(row)
    print("Saved. Answers are marked by key words, so check a few by hand in results_detail.json.")


if __name__ == "__main__":
    main()
