
"""Convert a saved Actor input without contacting any service."""

import json
from pathlib import Path
import re
import sys
from urllib.parse import parse_qs, urlsplit

HERE = Path(__file__).resolve().parent
CONFIG = json.loads((HERE / "profiles.json").read_text(encoding="utf-8"))
CONTRACTS = json.loads((HERE.parent / "schemas/actor-input-contracts.json").read_text(encoding="utf-8"))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def is_text(value):
    return isinstance(value, str) and bool(value.strip())


def nonempty_list(value, key):
    require(isinstance(value, list) and value, f"{key} must be a nonempty list.")
    return value


def links(value, key, hostname_pattern, warn):
    for entry in nonempty_list(value, key):
        raw = entry.get("url") if isinstance(entry, dict) else entry
        require(is_text(raw), f"{key} needs a URL in every entry.")
        raw = raw.strip()
        try:
            url = urlsplit(raw)
            allowed = (url.scheme in {"http", "https"} and url.hostname
                       and re.fullmatch(hostname_pattern, url.hostname)
                       and url.username is None and url.password is None
                       and url.port in {None, 443 if url.scheme == "https" else 80})
        except ValueError:
            allowed = False
        require(allowed, f"{key} contains an unsupported URL.")
        if isinstance(entry, dict) and entry.keys() - {"url"}:
            warn(f"{key} request metadata was not copied.")
        yield raw, url


def validate(value, schema, key):
    valid_type = {
        "string": isinstance(value, str),
        "integer": (type(value) in (int, float) and abs(value) <= 2**53 - 1
                    and value == int(value)),
        "boolean": isinstance(value, bool),
        "array": isinstance(value, list),
    }
    require(valid_type[schema["type"]], f"{key} must have type {schema['type']}.")
    require("enum" not in schema or value in schema["enum"], f"{key} has no supported value.")
    if "minimum" in schema:
        require(value >= schema["minimum"], f"{key} is below its minimum.")
    if "maximum" in schema:
        require(value <= schema["maximum"], f"{key} is above its maximum.")
    if "minItems" in schema:
        require(len(value) >= schema["minItems"], f"{key} has too few entries.")
    if "minLength" in schema:
        require(len(value) >= schema["minLength"], f"{key} is too short.")
    if "pattern" in schema:
        require(re.search(schema["pattern"], value), f"{key} has an invalid format.")
    if "items" in schema:
        for item in value:
            validate(item, schema["items"], key + " entry")


def convert_input(profile_name, source):
    require(profile_name in CONFIG["profiles"], "Choose a supported migration profile.")
    require(isinstance(source, dict), "Input must be a JSON object.")
    profile = CONFIG["profiles"][profile_name]
    actor = profile["actor"]
    warnings, used, result = {}, set(), {}

    def warn(message):
        warnings[message] = None

    def take(key):
        used.add(key)
        return source.get(key)

    for old, new in profile["fields"].items():
        value = take(old)
        if value is not None and value != "":
            result[new] = value

    if profile_name == "zillow-scraper":
        result["searchUrls"] = []
        for raw, url in links(take("searchUrls"), "searchUrls", r"(?:www\.)?zillow\.com", warn):
            require(url.path not in ("", "/") and not re.match(r"^/(?:homedetails|b|community)/", url.path, re.I)
                    and not re.search(r"[0-9]+_zpid(?:/|$)", url.path, re.I),
                    "Use a Zillow search URL, not a home or building link.")
            result["searchUrls"].append(raw)
        if take("extractionMethod") is not None:
            warn("extractionMethod is not copied. Compare coverage for each URL.")
    elif profile_name == "zillow-zip-search":
        zips = nonempty_list(take("zipCodes"), "zipCodes")
        require(all(isinstance(z, str) and re.fullmatch(r"[0-9]{5}", z) for z in zips),
                "Use five-digit ZIP strings.")
        result["locations"] = list(dict.fromkeys(zips))

        def flag(key, default=False):
            value = take(key)
            require(key not in source or isinstance(value, bool), f"{key} must be a boolean.")
            return source.get(key, default)

        agent, owner, rent, sold = (flag("forSaleByAgent", True), flag("forSaleByOwner"),
                                    flag("forRent"), flag("sold"))
        require(sum((agent or owner, rent, sold)) == 1,
                "Select one listing type per file: for sale, for rent, or sold.")
        result["listingType"] = "forRent" if rent else "sold" if sold else "forSale"
        if owner and not agent:
            result["fsbo"] = True
        if agent:
            warn("For-sale categories may differ. Use a filtered Zillow search URL for exact selection.")
        days = take("daysOnZillow")
        if days is not None:
            result["daysOnZillow"] = "any" if days == "" else days
    elif profile_name == "airbnb":
        queries, urls = take("locationQueries"), take("startUrls")
        locations = []
        if queries is not None and queries != []:
            for value in nonempty_list(queries, "locationQueries"):
                require(is_text(value), "Each locationQueries entry must be a nonempty string.")
                locations.append(value.strip())
        if urls is not None and urls != []:
            locations.extend(raw for raw, _ in links(
                urls, "startUrls", r"(?:www\.)?airbnb\.[a-z]{2,3}(?:\.[a-z]{2})?", warn))
        require(locations, "Provide locationQueries or startUrls.")
        result["locationQueries"] = list(dict.fromkeys(locations))
        locale = take("locale")
        if locale is not None and locale != "":
            require(isinstance(locale, str) and re.fullmatch(r"[a-z]{2}(?:-[a-z]{2})?", locale, re.I),
                    "locale must be a language or language-region code.")
            result["locale"] = locale.split("-")[0].lower()
    elif profile_name == "booking":
        urls = take("startUrls")
        if urls is not None and urls != []:
            require("search" not in result, "Provide either search or startUrls. Split mixed inputs.")
            result["startUrls"] = []
            for raw, url in links(urls, "startUrls", r"(?:www\.)?booking\.com", warn):
                require(re.match(r"^/(?:searchresults(?:\.[a-z-]+)?\.html$|hotel/)", url.path, re.I),
                        "Use a Booking.com search or hotel URL. Shared lists must be expanded first.")
                result["startUrls"].append({"url": raw})
        else:
            require(is_text(result.get("search")), "Provide search or startUrls.")
            result.setdefault("sortBy", "distance_from_search")
        kind = take("propertyType")
        if kind is not None and kind != "":
            require(isinstance(kind, str) and kind in CONFIG["bookingPropertyTypes"],
                    "propertyType has no equivalent in this Actor. Choose a type in its Input tab.")
            result["propertyType"] = CONFIG["bookingPropertyTypes"][kind]
        stars = take("starsCountFilter")
        if stars is not None and stars not in ("", "any"):
            result["starsCountFilter"] = [stars]
        details = take("extractAdditionalHotelData")
        require(details is None or isinstance(details, bool), "extractAdditionalHotelData must be a boolean.")
        result["includeDetails"] = result["includeHotelPage"] = details is True
        if "minMaxPrice" in result:
            price = result["minMaxPrice"]
            bounds = re.fullmatch(r"([0-9]+)\s*-\s*([0-9]+)", price) if isinstance(price, str) else None
            require(bounds and int(bounds[1]) <= int(bounds[2]), "minMaxPrice must be a closed range such as 80-200.")
    elif profile_name == "tripadvisor":
        query, urls, limit = take("query"), take("startUrls"), take("maxItemsPerQuery")
        searches, pages = [], []
        if query is not None and query != "":
            require(is_text(query), "query must be a nonempty string.")
            searches.append(query.strip())
        if urls is not None and urls != []:
            for raw, url in links(urls, "startUrls", r"(?:[a-z]{2,3}\.|www\.)?tripadvisor\.[a-z]{2,3}(?:\.[a-z]{2})?", warn):
                search = parse_qs(url.query, keep_blank_values=True).get("q", [""])[0]
                if re.fullmatch(r"/Search/?", url.path, re.I) and is_text(search):
                    searches.append(search.strip())
                else:
                    require(re.match(r"^/(?:Hotel_Review|Restaurant_Review|Attraction_Review|AttractionProductReview)-.*-d[0-9]+(?:-|\.html)", url.path, re.I),
                            "Use a Tripadvisor search URL with q= or a specific place URL.")
                    pages.append({"url": raw})
        require(bool(searches) != bool(pages), "Provide a Tripadvisor query or place URLs. Split mixed inputs.")
        if searches:
            result.update(mode="search", searchQueries=list(dict.fromkeys(searches)))
            if limit is not None and limit != "":
                result["maxSearchResults"] = limit
            warn("Search returns matching places. It does not crawl every place in a destination.")
        else:
            result.update(mode="reviews", startUrls=pages, maxReviewsPerPlace=10)
            warn("Place URLs produce reviews. Edit maxReviewsPerPlace to change the example limit of 10.")
            if limit is not None and limit != "":
                warn("maxItemsPerQuery was a place limit and was not copied.")

    ignored = sorted(source.keys() - used)
    if ignored:
        warn("Review fields not copied: " + ", ".join(ignored) + ".")
    schema = CONTRACTS[actor]
    for key in schema.get("required", []):
        require(key in result, f"{key} is required.")
    for key, value in result.items():
        validate(value, schema["properties"][key], key)
    return {"actor": actor, "input": result, "warnings": list(warnings)}


def main():
    try:
        require(len(sys.argv) == 3, "Usage: python3 migrations/convert_input.py PROFILE INPUT.json")
        profile, filename = sys.argv[1:]
        raw = sys.stdin.read() if filename == "-" else Path(filename).read_text(encoding="utf-8")
        print(json.dumps(convert_input(profile, json.loads(raw)), indent=2, ensure_ascii=False))
    except json.JSONDecodeError:
        sys.exit("Input is not valid JSON.")
    except (OSError, ValueError) as error:
        sys.exit(str(error))


if __name__ == "__main__":
    main()
