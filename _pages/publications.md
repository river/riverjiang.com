---
title: Publications
eyebrow: Research
lede: Peer-reviewed work on machine learning for echocardiography and the electrocardiogram. Updated weekly from PubMed.
---

{% assign by_year = site.data.publications | group_by: "year" %}
<div class="pub-years">
{% for group in by_year %}
  <section class="section">
    <h2 class="section-label mono">{{ group.name }}</h2>
    <div class="section-body">
      <ol class="pubs">
        {% for pub in group.items %}
          {% include publication.html pub=pub hide_year=true %}
        {% endfor %}
      </ol>
    </div>
  </section>
{% endfor %}
</div>

<p class="page-note">See also the <a href="https://pubmed.ncbi.nlm.nih.gov/?term=River+Jiang%5Bauthor%5D&sort=date&sort_order=desc" target="_blank" rel="noopener">live search on PubMed</a>.</p>
