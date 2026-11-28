---
title: Writing
eyebrow: Notes
lede: Occasional notes on tools, code and clinical research.
permalink: /blog/
---

<ul class="post-list">
  {% for post in site.posts %}
  <li class="post-item">
    <time class="post-item-date mono" datetime="{{ post.date | date_to_xmlschema }}">{{ post.date | date: "%b %Y" }}</time>
    <div class="post-item-body">
      <a class="post-item-title" href="{{ post.url | relative_url }}">{{ post.title }}</a>
      <p class="post-item-excerpt">{{ post.content | strip_html | truncatewords: 30 }}</p>
    </div>
  </li>
  {% endfor %}
</ul>
