import html
import json
import os
import re

import requests


def fetch_publications():
    """Fetch publications from PubMed and generate markdown"""

    # Search PubMed
    query = "River Jiang[Author]"
    esearch_url = f"https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term={query}&retmode=json&sort=pub+date"

    esearch_response = requests.get(esearch_url)
    esearch_response.raise_for_status()
    esearch_data = esearch_response.json()

    ids = esearch_data["esearchresult"]["idlist"]

    if not ids:
        print("No publications found.")
        return []

    # Fetch summaries
    summary_url = f"https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id={','.join(ids)}&retmode=json"
    summary_response = requests.get(summary_url)
    summary_response.raise_for_status()
    summary_data = summary_response.json()

    # Parse publications
    publications = []
    for item in summary_data["result"].values():
        if "uid" not in item:
            continue

        title = item.get("title", "No title available")
        authors = ", ".join([author["name"] for author in item.get("authors", [])])
        journal = item.get("source", "N/A")
        pubdate = item.get("pubdate", "N/A")
        year = pubdate[:4] if pubdate != "N/A" else "N/A"
        uid = item["uid"]

        # Parse date for sorting
        sortdate = item.get("sortpubdate", item.get("pubdate", ""))

        publications.append(
            {
                "title": title,
                "authors": authors,
                "journal": journal,
                "year": year,
                "pubdate": pubdate,
                "sortdate": sortdate,
                "uid": uid,
                "url": f"https://pubmed.ncbi.nlm.nih.gov/{uid}",
            }
        )

    # Sort by date (most recent first)
    publications.sort(key=lambda x: x["sortdate"], reverse=True)

    return publications


ALLOWED_TAGS = ("i", "b", "sup", "sub")


def clean_title(raw):
    """PubMed titles may contain entity-encoded inline markup (e.g. <i>KCNQ1</i>).
    Decode it, escape everything, then re-enable a small allow-list of tags."""
    text = html.escape(html.unescape(raw).strip().rstrip("."), quote=False)
    for tag in ALLOWED_TAGS:
        text = re.sub(rf"&lt;(/?){tag}&gt;", rf"<\1{tag}>", text, flags=re.IGNORECASE)
    return text


def write_data(publications, path="_data/publications.json"):
    """Write structured publication data consumed by the Jekyll templates
    (_pages/publications.md and the homepage)."""

    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = [
        {
            "title": clean_title(pub["title"]),
            "authors": pub["authors"],
            "journal": pub["journal"],
            "year": pub["year"],
            "pmid": pub["uid"],
            "url": pub["url"],
        }
        for pub in publications
    ]
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")


def main():
    print("Fetching publications from PubMed...")
    publications = fetch_publications()
    print(f"Found {len(publications)} publications")

    if not publications:
        # An empty result is far more likely a PubMed hiccup than reality;
        # keep the existing data rather than blanking the site.
        print("No publications returned; leaving existing data unchanged.")
        return

    write_data(publications)

    print("Publication data updated successfully!")


if __name__ == "__main__":
    main()
