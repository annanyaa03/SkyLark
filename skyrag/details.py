"""Everything about one plane. Kept apart from agent.py so that the map does not have to load the AI libraries."""
from concurrent.futures import ThreadPoolExecutor

import sources
from places import distance_km
from traffic import shape


def details(traffic, f):
    """Everything known about one plane. Used by the AI and by the page."""
    with ThreadPoolExecutor(3) as pool:   # ask the three services at the same time
        jobs = [pool.submit(sources.route, f), pool.submit(sources.aircraft, f), pool.submit(traffic.path, f)]
        route, aircraft, path = [job.result() for job in jobs]
    result = {"flight": f, "aircraft": aircraft, "route": route, "path": path, "path_shape": shape(path)}
    if route:
        left = distance_km(f["lat"], f["lon"], route["to"]["lat"], route["to"]["lon"])
        done = distance_km(f["lat"], f["lon"], route["from"]["lat"], route["from"]["lon"])
        total = distance_km(route["from"]["lat"], route["from"]["lon"], route["to"]["lat"], route["to"]["lon"])
        # A route found by callsign can be wrong. If the plane is far from the line between the two airports, do not trust it.
        result["route_fits"] = left + done < total * 1.35 + 300
        result["km_left"], result["km_done"] = round(left), round(done)
        result["minutes_left"] = round(left * 1000 / max(f["speed"], 120) / 60 + 8)
    return result
