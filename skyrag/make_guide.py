"""Creates data/documents/flight-guide.pdf, the document that SkyLark starts with. Written for this project."""
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer

TOPICS = [
    ("Why planes fly in circles", "A plane that flies in circles near an airport is usually in a holding pattern. Controllers use holding patterns when more planes arrive than the runway can take, when the weather is bad, or when a runway is closed for a short time. The pattern is shaped like a racetrack, with two turns and two straight legs. One lap takes about four minutes. Turns are to the right unless the chart says otherwise. Planes that hold at the same place are kept at different heights, usually 1,000 feet apart."),
    ("Go-arounds", "A go-around is when a plane stops its landing and climbs away again. It is a normal and safe manoeuvre that pilots practise often. Common reasons are a plane still on the runway, strong or changing wind, poor visibility, or an approach that is not steady. After a go-around the plane usually joins the queue again and lands 10 to 20 minutes later."),
    ("Coming down to land", "Airliners normally start to come down about 150 to 250 kilometres before the airport. A common rule of thumb is three nautical miles for every 1,000 feet of height to lose. A normal descent is about 1,500 to 2,500 feet a minute. On the last part, called final approach, the plane follows a path that slopes down at about three degrees."),
    ("Climbing and cruising", "Most airliners cruise between 30,000 and 40,000 feet. The air is thin there, so the plane meets less drag and burns less fuel. On long flights a plane often climbs in steps, because it can fly higher as it becomes lighter. Short flights stay lower, because there is not enough time to climb high and come down again."),
    ("Jet streams", "Jet streams are narrow bands of very fast wind, usually found between about 30,000 and 40,000 feet. They blow mostly from west to east and can be faster than 160 kilometres an hour. A plane flying east with a jet stream arrives sooner and burns less fuel. A plane flying west may take a longer route to avoid it. This is why a trip can be faster in one direction than in the other."),
    ("Why routes look curved", "The shortest path between two places on a round Earth is called a great circle. On a flat map it often looks like a curve that bends towards the pole. Planes stay close to this path when they can, but real routes also depend on wind, weather, closed airspace and the airways that controllers use."),
    ("Transponder codes", "A transponder is a radio that answers radar with a four-digit code, also called a squawk. Three codes have a special meaning. 7700 means an emergency. 7600 means radio failure. 7500 means unlawful interference. A code on its own does not say what has happened, and it can be set by mistake for a moment. Only the airline or the authorities can confirm the reason."),
    ("Fast descents", "A plane may come down quickly for several reasons. Controllers may ask for it, or the plane may be higher than planned near the airport. The most serious reason is a loss of cabin pressure. In that case the crew put on oxygen masks and descend to about 10,000 feet, where people can breathe normally. A fast descent on a tracking screen can also be a data error."),
    ("Reading airport weather", "Airports publish a weather report called a METAR, usually every 30 or 60 minutes. It gives the wind direction and speed, visibility, cloud, temperature, dew point and pressure. The wind direction is where the wind comes from. When the temperature and the dew point are almost the same, fog is likely. Low cloud and poor visibility reduce the number of landings an airport can handle, which causes delays."),
    ("Thunderstorms", "Pilots do not fly through thunderstorms. They contain strong up and down draughts, hail, lightning and heavy turbulence. Planes fly around them, often by 20 nautical miles or more. A line of storms near an airport can stop arrivals for a while, so planes slow down, hold, or go to another airport. On a tracking map this looks like a bend in the route."),
    ("Diversions", "A diversion is a landing at a different airport from the one planned. The usual reasons are bad weather, a closed runway, a medical problem on board, a technical fault, or not enough fuel to keep waiting. Every flight carries fuel to reach an alternate airport and still have a reserve. A diversion is a planned option and not a failure."),
    ("How flight tracking works", "Most airliners broadcast their position, height and speed about once a second using a system called ADS-B. Receivers on the ground pick this up, and many belong to volunteers. Coverage is good over land and weak over oceans, deserts and mountains, so a plane can disappear from the map while it flies normally. ADS-B does not send the origin or the destination. Tracking sites look these up from the callsign, so they can be missing or wrong."),
    ("Callsigns and flight numbers", "The flight number on a ticket is for passengers, such as 6E 2341. On the radio each flight uses a callsign, which starts with a three-letter airline code, such as IGO for IndiGo. The spoken name can be different: British Airways is Speedbird. Some airlines use a callsign with different digits from the ticket, to avoid two similar calls on the same frequency."),
    ("White trails", "The white lines behind planes are called contrails. They form when water vapour from the engines freezes in very cold air, usually above about 26,000 feet. In dry air the trail disappears quickly. In moist air it can last for hours and spread out like thin cloud."),
    ("Turbulence", "Turbulence is uneven air that makes a plane shake. It comes from storms, jet streams, mountains, or warm air rising from the ground. Planes are built to handle far more than normal turbulence. The main risk is to people who are not wearing a seat belt. Pilots often change height to find smoother air, so a small change of height in the middle of a flight is common."),
    ("Runways and wind", "Planes take off and land into the wind when possible, because this lowers their speed over the ground. Runway numbers show the direction, rounded to the nearest ten degrees with the last zero removed. Runway 27 points west, at about 270 degrees. When the wind changes, controllers switch the runway direction, and planes may have to wait or fly a longer path."),
]


def main():
    style, page = getSampleStyleSheet(), []
    page += [Paragraph("Flight Guide", style["Title"]), Paragraph("Plain explanations of what planes do. Written for the SkyLark student project. Not for use in real flying.", style["Italic"]), Spacer(1, 16)]
    for i, (title, text) in enumerate(TOPICS):
        if i and i % 2 == 0:
            page.append(PageBreak())
        page += [Paragraph(title, style["Heading2"]), Paragraph(text, style["BodyText"]), Spacer(1, 14)]
    SimpleDocTemplate("data/documents/flight-guide.pdf", pagesize=A4, title="Flight Guide").build(page)


if __name__ == "__main__":
    main()
