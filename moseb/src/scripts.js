/* ==========================================================================
   PENNYBLOOM — Blogger Progressive Enhancement & JSON Feed Engine
   ========================================================================== */

(function () {
  'use strict';

  var CONFIG = window.PENNYBLOOM_CONFIG || {
    brand: {
      authorName: 'BM Asoshido',
      email: 'contact@pennybloom.com',
      pinterestUrl: 'https://pinterest.com'
    },
    images: {
      founderPortrait: ''
    },
    newsletter: {
      formId: 'REPLACE_WITH_KIT_FORM_ID',
      actionUrl: 'https://app.kit.com/forms/REPLACE_WITH_KIT_FORM_ID/subscriptions'
    },
    feeds: {
      featuredLabel: 'Featured',
      featuredCount: 4,
      latestCount: 6,
      categorySections: [],
      relatedCount: 5,
      postsPerPage: 20
    },
    routes: {
      aboutPage: '/p/about-us.html'
    }
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeBodyHtml(html) {
    if (!html) return '';
    return String(html).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  }

  function formatDate(isoString) {
    if (!isoString) return '';
    try {
      var d = new Date(isoString);
      return d.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
    } catch (e) {
      return '';
    }
  }

  function stripHtml(html) {
    var div = document.createElement('div');
    div.innerHTML = html || '';
    return (div.textContent || div.innerText || '').trim();
  }

  function truncateWords(text, maxWords) {
    var words = (text || '').split(/\s+/).filter(Boolean);
    if (words.length <= maxWords) return words.join(' ');
    return words.slice(0, maxWords).join(' ') + '...';
  }

  function upgradeBloggerThumb(url) {
    if (!url) return '';
    return url
      .replace(/\/s72-c(\/|$)/, '/w800-h500-c$1')
      .replace(/=s72-c$/, '=w800-h500-c')
      .replace(/\/s72-w[0-9]+-h[0-9]+-c(\/|$)/, '/w800-h500-c$1');
  }

  function getPathname(url) {
    if (!url) return '';
    try {
      return new URL(url, window.location.origin).pathname;
    } catch (e) {
      return String(url).replace(/^https?:\/\/[^/]+/i, '').split('?')[0].split('#')[0];
    }
  }

  function getLabelFromPath() {
    var match = /^\/search\/label\/([^/?#]+)/.exec(window.location.pathname);
    if (!match || !match[1]) return '';
    try {
      return decodeURIComponent(match[1].replace(/\+/g, ' '));
    } catch (e) {
      return match[1];
    }
  }

  function normalizeEntry(entry) {
    var title = entry.title && entry.title.$t ? entry.title.$t : 'Untitled';
    var url = '#';
    var links = entry.link || [];
    for (var i = 0; i < links.length; i++) {
      if (links[i].rel === 'alternate') {
        url = links[i].href;
        break;
      }
    }
    var thumb = '';
    if (entry.media$thumbnail && entry.media$thumbnail.url) {
      thumb = upgradeBloggerThumb(entry.media$thumbnail.url);
    } else if (entry.content && entry.content.$t) {
      var m = /<img[^>]+src=['"]([^'"]+)['"]/i.exec(entry.content.$t);
      if (m && m[1]) thumb = m[1];
    } else if (entry.summary && entry.summary.$t) {
      var sm = /<img[^>]+src=['"]([^'"]+)['"]/i.exec(entry.summary.$t);
      if (sm && sm[1]) thumb = sm[1];
    }
    var labels = (entry.category || []).map(function (c) {
      return c.term;
    });
    var fullHtml = (entry.content && entry.content.$t) || '';
    var rawText = (entry.summary && entry.summary.$t) || fullHtml || '';
    return {
      title: title,
      url: url,
      pathname: getPathname(url),
      thumb: thumb,
      date: formatDate(entry.published && entry.published.$t),
      excerpt: truncateWords(stripHtml(rawText), 24),
      content: fullHtml || rawText,
      labels: labels
    };
  }

  function fetchFeedUrl(endpoint) {
    return fetch(endpoint)
      .then(function (res) {
        if (!res.ok) throw new Error('Feed request failed');
        return res.json();
      })
      .then(function (json) {
        var feed = json.feed || {};
        var entries = (feed.entry || []).map(normalizeEntry);
        var total =
          feed.openSearch$totalResults && feed.openSearch$totalResults.$t
            ? parseInt(feed.openSearch$totalResults.$t, 10)
            : entries.length;
        return { posts: entries, total: total };
      })
      .catch(function () {
        return { posts: [], total: 0 };
      });
  }

  function fetchFeed(label, maxResults, startIndex, query) {
    var max = maxResults || 6;
    var start = startIndex || 1;

    // Optional local preview hook injected by preview server when offline
    if (window.__NS_PREVIEW_FEED__ && typeof window.__NS_PREVIEW_FEED__ === 'function') {
      return Promise.resolve(window.__NS_PREVIEW_FEED__(label, max, start, query));
    }

    var base = '/feeds/posts/default';
    if (label) {
      base += '/-/' + encodeURIComponent(label);
    }
    var endpoint =
      base +
      '?alt=json&max-results=' +
      encodeURIComponent(String(max)) +
      '&start-index=' +
      encodeURIComponent(String(start));
    if (query) {
      endpoint += '&q=' + encodeURIComponent(query);
    }

    return fetchFeedUrl(endpoint);
  }

  function fetchPagesFeed(maxResults) {
    var max = maxResults || 50;
    var endpoint =
      '/feeds/pages/default?alt=json&max-results=' + encodeURIComponent(String(max));
    return fetchFeedUrl(endpoint);
  }

  /* ------------------------------------------------------------------------
     Header: Search Modal & Mobile Slide-Out Drawer
     ------------------------------------------------------------------------ */
  function initHeader() {
    var header = document.getElementById('ns-header');
    var toggle = document.getElementById('ns-mobile-toggle');
    var drawer = document.getElementById('ns-mobile-drawer');
    var searchBtn = document.getElementById('ns-search-trigger');
    var searchModal = document.getElementById('ns-search-modal');
    var searchInput = document.getElementById('ns-search-modal-input');

    var menuTimer = null;
    var searchTimer = null;

    function openMenu() {
      if (!header || !drawer || !toggle) return;
      closeSearch();
      if (menuTimer) {
        clearTimeout(menuTimer);
        menuTimer = null;
      }
      drawer.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      toggle.setAttribute('aria-label', 'Close menu');
      requestAnimationFrame(function () {
        header.classList.add('is-menu-open');
      });
    }

    function closeMenu() {
      if (!header || !drawer || !toggle || drawer.hidden) return;
      header.classList.remove('is-menu-open');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', 'Open menu');
      menuTimer = setTimeout(function () {
        if (!header.classList.contains('is-menu-open')) {
          drawer.hidden = true;
        }
      }, 220);
    }

    function openSearch() {
      if (!searchModal) return;
      closeMenu();
      if (searchTimer) {
        clearTimeout(searchTimer);
        searchTimer = null;
      }
      searchModal.hidden = false;
      document.documentElement.classList.add('ns-search-open');
      requestAnimationFrame(function () {
        searchModal.classList.add('is-open');
        if (searchInput) {
          try {
            searchInput.focus({ preventScroll: true });
          } catch (e) {
            searchInput.focus();
          }
        }
      });
    }

    function closeSearch() {
      if (!searchModal || searchModal.hidden) return;
      searchModal.classList.remove('is-open');
      document.documentElement.classList.remove('ns-search-open');
      searchTimer = setTimeout(function () {
        if (!searchModal.classList.contains('is-open')) {
          searchModal.hidden = true;
        }
      }, 220);
    }

    if (toggle) {
      toggle.addEventListener('click', function (e) {
        e.stopPropagation();
        if (header.classList.contains('is-menu-open')) {
          closeMenu();
        } else {
          openMenu();
        }
      });
    }

    if (drawer) {
      drawer.addEventListener('click', function (e) {
        var link = e.target.closest('a');
        if (link) closeMenu();
      });
    }

    if (searchBtn) {
      searchBtn.addEventListener('click', function (e) {
        e.preventDefault();
        if (searchModal && searchModal.classList.contains('is-open')) {
          closeSearch();
        } else {
          openSearch();
        }
      });
    }

    if (searchModal) {
      searchModal.addEventListener('click', function (e) {
        if (e.target === searchModal) closeSearch();
      });
    }

    document.addEventListener('click', function (e) {
      if (header && header.classList.contains('is-menu-open') && !header.contains(e.target)) {
        closeMenu();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeSearch();
        closeMenu();
      }
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth > 1120) {
        closeMenu();
      }
    });
  }

  /* ------------------------------------------------------------------------
     Newsletter Form (Kit Public Form Endpoint)
     ------------------------------------------------------------------------ */
  function initNewsletter() {
    var forms = document.querySelectorAll('.ns-newsletter-form');
    forms.forEach(function (form) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        var statusEl = form.querySelector('.ns-newsletter-form__status');
        var nameInput = form.querySelector('input[name="name"]');
        var emailInput = form.querySelector('input[name="email"]');
        var submitBtn = form.querySelector('button[type="submit"]');

        var name = nameInput ? nameInput.value.trim() : '';
        var email = emailInput ? emailInput.value.trim() : '';

        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          if (statusEl) statusEl.textContent = 'Please enter a valid email address.';
          if (emailInput) emailInput.focus();
          return;
        }

        if (submitBtn) submitBtn.disabled = true;
        if (statusEl) statusEl.textContent = 'Subscribing...';

        function showThankYou() {
          var box = document.createElement('div');
          box.className = 'ns-newsletter-success';
          box.setAttribute('role', 'status');
          box.setAttribute('aria-live', 'polite');

          var title = document.createElement('h3');
          title.className = 'ns-newsletter-success__title';
          title.textContent = 'Thank you!';

          var body = document.createElement('p');
          body.className = 'ns-newsletter-success__text';
          body.textContent = 'You have successfully joined our subscriber list.';

          box.appendChild(title);
          box.appendChild(body);
          form.replaceWith(box);
          requestAnimationFrame(function () {
            box.classList.add('is-visible');
          });
        }

        // Local preview short-circuit so testing does not send dummy emails to Kit
        if (window.__NS_PREVIEW_MODE__) {
          setTimeout(showThankYou, 250);
          return;
        }

        var actionUrl =
          form.getAttribute('data-kit-action') ||
          (CONFIG.newsletter && CONFIG.newsletter.actionUrl) ||
          '';
        if (!actionUrl || actionUrl.indexOf('REPLACE_WITH_KIT_FORM_ID') !== -1) {
          if (submitBtn) submitBtn.disabled = false;
          if (statusEl) {
            statusEl.textContent = 'Newsletter endpoint not configured yet. Add your Kit Form ID in theme-config.json.';
          }
          return;
        }

        var formData = new FormData();
        formData.append('email_address', email);
        if (name) {
          formData.append('fields[first_name]', name);
        }

        fetch(actionUrl, {
          method: 'POST',
          body: formData,
          mode: 'no-cors'
        })
          .then(function () {
            showThankYou();
          })
          .catch(function () {
            if (submitBtn) submitBtn.disabled = false;
            if (statusEl) {
              statusEl.textContent = 'Connection error. Please check your internet and try again.';
            }
          });
      });
    });
  }

  /* ------------------------------------------------------------------------
     Share Buttons (URL-encoded safely in JS instead of fragile Blogger expr)
     ------------------------------------------------------------------------ */
  function initShareButtons() {
    var rows = document.querySelectorAll('.ns-share-row');
    rows.forEach(function (row) {
      var shareUrl = row.getAttribute('data-share-url') || window.location.href;
      var shareTitle = row.getAttribute('data-share-title') || document.title || '';
      var shareImage = row.getAttribute('data-share-image') || '';

      var fb = row.querySelector('[data-share-net="facebook"]');
      if (fb) {
        fb.href =
          'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(shareUrl);
      }

      var pin = row.querySelector('[data-share-net="pinterest"]');
      if (pin) {
        pin.href =
          'https://pinterest.com/pin/create/button/?url=' +
          encodeURIComponent(shareUrl) +
          '&media=' +
          encodeURIComponent(shareImage) +
          '&description=' +
          encodeURIComponent(shareTitle);
      }

      var x = row.querySelector('[data-share-net="x"]');
      if (x) {
        x.href =
          'https://twitter.com/intent/tweet?url=' +
          encodeURIComponent(shareUrl) +
          '&text=' +
          encodeURIComponent(shareTitle);
      }
    });
  }

  /* ------------------------------------------------------------------------
     Homepage JSON Feed Grids (with automatic latest-post fallback for Featured)
     ------------------------------------------------------------------------ */
  function renderCardHtml(post) {
    var imgHtml = post.thumb
      ? '<a class="ns-post-card__thumb" href="' +
        escapeHtml(post.url) +
        '"><img loading="lazy" src="' +
        escapeHtml(post.thumb) +
        '" alt="' +
        escapeHtml(post.title) +
        '" /></a>'
      : '';
    var dateHtml = post.date
      ? '<time class="ns-post-card__date">' + escapeHtml(post.date) + '</time>'
      : '';
    return (
      '<article class="ns-post-card">' +
      imgHtml +
      '<h3 class="ns-post-card__title"><a href="' +
      escapeHtml(post.url) +
      '">' +
      escapeHtml(post.title) +
      '</a></h3>' +
      dateHtml +
      '</article>'
    );
  }

  /* ------------------------------------------------------------------------
     Hybrid "Posts You Would LOVE!!!" Section:
     1) Posts pinned with the 'Featured' label (manual WordPress-style sticky)
     2) Remaining slots filled from Blogger's real PopularPosts Stats pool
     3) If still under 4, fill with older non-duplicate posts (skips Latest Posts)
     ------------------------------------------------------------------------ */
  function readPopularPool() {
    var items = document.querySelectorAll('#ns-popular-pool .ns-popular-pool__item');
    var list = [];
    items.forEach(function (node) {
      var url = node.getAttribute('data-url') || '';
      var title = node.getAttribute('data-title') || '';
      if (!url || !title) return;
      list.push({
        title: title,
        url: url,
        pathname: getPathname(url),
        thumb: node.getAttribute('data-thumb') || '',
        date: node.getAttribute('data-date') || '',
        excerpt: '',
        content: '',
        labels: []
      });
    });
    return list;
  }

  function mergeUniquePosts(lists, limit) {
    var out = [];
    var seen = {};
    for (var i = 0; i < lists.length; i++) {
      var arr = lists[i] || [];
      for (var j = 0; j < arr.length; j++) {
        var p = arr[j];
        if (!p || !p.url) continue;
        var key = (p.pathname || p.url).toLowerCase();
        if (window.__NS_PREVIEW_MODE__) {
          key += '|' + (p.title || '').toLowerCase();
        }
        if (seen[key]) continue;
        seen[key] = true;
        out.push(p);
        if (out.length >= limit) return out;
      }
    }
    return out;
  }

  function initHybridLovedSection() {
    var grid = document.querySelector('[data-ns-hybrid-loved="true"]');
    if (!grid) return;

    var count = parseInt(grid.getAttribute('data-ns-count') || '4', 10);
    var label =
      grid.getAttribute('data-ns-label') ||
      (CONFIG.feeds && CONFIG.feeds.featuredLabel) ||
      'Featured';
    var emptyMsg =
      grid.getAttribute('data-ns-empty') ||
      'Add the Featured label to posts in Blogger or publish more posts to populate this section.';
    var latestSkip = (CONFIG.feeds && CONFIG.feeds.latestCount) || 6;
    var popularPosts = readPopularPool();

    fetchFeed(label, count, 1).then(function (featuredRes) {
      var featuredPosts = featuredRes.posts || [];

      // If no Featured posts exist and Blogger Stats already filled the SSR grid, keep SSR as-is (zero flicker)
      if (!featuredPosts.length && popularPosts.length >= count) {
        return;
      }

      var combined = mergeUniquePosts([featuredPosts, popularPosts], count);
      if (combined.length >= count) {
        grid.innerHTML = combined.map(renderCardHtml).join('');
        return;
      }

      // Only if BOTH Featured and Blogger Stats total fewer than 4, fill with older posts (skipping Latest Posts)
      fetchFeed('', latestSkip + count + 4, 1).then(function (recentRes) {
        var allRecent = recentRes.posts || [];
        var olderSlice = allRecent.slice(latestSkip);
        var finalPosts = mergeUniquePosts([combined, olderSlice, allRecent], count);
        if (!finalPosts.length) {
          grid.innerHTML = '<p class="ns-feed-empty">' + escapeHtml(emptyMsg) + '</p>';
          return;
        }
        grid.innerHTML = finalPosts.map(renderCardHtml).join('');
      });
    });
  }

  function initHomeFeeds() {
    var containers = document.querySelectorAll('[data-ns-feed]');
    containers.forEach(function (el) {
      var label = el.getAttribute('data-ns-label') || '';
      var count = parseInt(el.getAttribute('data-ns-count') || '3', 10);
      var allowFallback = el.getAttribute('data-ns-fallback-latest') === 'true';
      var emptyMsg =
        el.getAttribute('data-ns-empty') ||
        'Publish posts in Blogger to populate this section.';

      fetchFeed(label, count, 1).then(function (res) {
        if (res.posts.length) {
          el.innerHTML = res.posts.map(renderCardHtml).join('');
          return;
        }
        if (allowFallback && label) {
          fetchFeed('', count, 1).then(function (latest) {
            if (!latest.posts.length) {
              el.innerHTML = '<p class="ns-feed-empty">' + escapeHtml(emptyMsg) + '</p>';
              return;
            }
            el.innerHTML = latest.posts.map(renderCardHtml).join('');
          });
          return;
        }
        el.innerHTML = '<p class="ns-feed-empty">' + escapeHtml(emptyMsg) + '</p>';
      });
    });
  }

  /* ------------------------------------------------------------------------
     Single Post: Dedup Featured Image + Related Posts Strip
     ------------------------------------------------------------------------ */
  function initSinglePost() {
    var featured = document.querySelector('.ns-single-featured img');
    var body = document.querySelector('.ns-single-content');

    if (featured && body) {
      var featuredSrc = (featured.getAttribute('src') || '')
        .split('?')[0]
        .replace(/\/(w\d+|s\d+)[^/]*\//, '/');
      var firstImg = body.querySelector('img');
      if (firstImg) {
        var firstSrc = (firstImg.getAttribute('src') || '')
          .split('?')[0]
          .replace(/\/(w\d+|s\d+)[^/]*\//, '/');
        if (
          featuredSrc &&
          firstSrc &&
          (firstSrc === featuredSrc ||
            firstSrc.indexOf(featuredSrc.split('/').pop()) !== -1)
        ) {
          var wrapper = firstImg.closest('.separator, figure, p');
          if (wrapper && wrapper.textContent.trim() === '') {
            wrapper.remove();
          } else {
            firstImg.remove();
          }
        }
      }
    }

    var relatedList = document.getElementById('ns-related-posts-list');
    if (relatedList) {
      var label = relatedList.getAttribute('data-ns-label') || '';
      var currentUrl = relatedList.getAttribute('data-ns-current-url') || window.location.href;
      var maxRelated = (CONFIG.feeds && CONFIG.feeds.relatedCount) || 5;

      function populate(posts) {
        var currentPath = getPathname(currentUrl);
        var filtered = posts.filter(function (p) {
          return (
            p.url !== currentUrl &&
            p.url !== window.location.href &&
            (!currentPath || p.pathname !== currentPath)
          );
        });
        var slice = filtered.slice(0, maxRelated);
        if (!slice.length) {
          var section = relatedList.closest('.ns-related-posts');
          if (section) section.hidden = true;
          return;
        }
        relatedList.innerHTML = slice
          .map(function (p) {
            return '<li><a href="' + escapeHtml(p.url) + '">' + escapeHtml(p.title) + '</a></li>';
          })
          .join('');
      }

      fetchFeed(label, maxRelated + 2, 1).then(function (res) {
        if (res.posts.length > 1 || !label) {
          populate(res.posts);
        } else {
          fetchFeed('', maxRelated + 2, 1).then(function (fallback) {
            populate(fallback.posts);
          });
        }
      });
    }
  }

  /* ------------------------------------------------------------------------
     Shared Card Builders for Archive & Search Views
     ------------------------------------------------------------------------ */
  function buildArchiveCard(post) {
    var img = post.thumb
      ? '<a class="ns-archive-card__image" href="' +
        escapeHtml(post.url) +
        '"><img loading="lazy" src="' +
        escapeHtml(post.thumb) +
        '" alt="' +
        escapeHtml(post.title) +
        '" /></a>'
      : '';
    return (
      '<article class="ns-archive-card">' +
      img +
      '<h2 class="ns-archive-card__title"><a href="' +
      escapeHtml(post.url) +
      '">' +
      escapeHtml(post.title) +
      '</a></h2>' +
      '<p class="ns-archive-card__date">' +
      escapeHtml(post.date) +
      '</p>' +
      '<p class="ns-archive-card__excerpt">' +
      escapeHtml(post.excerpt) +
      '</p>' +
      '</article>'
    );
  }

  function buildSearchCard(post) {
    var authorName = (CONFIG.brand && CONFIG.brand.authorName) || 'BM Asoshido';
    var aboutUrl = (CONFIG.routes && CONFIG.routes.aboutPage) || '/p/about-us.html';
    var img = post.thumb
      ? '<a class="ns-search-card__featured" href="' +
        escapeHtml(post.url) +
        '"><img loading="lazy" src="' +
        escapeHtml(post.thumb) +
        '" alt="' +
        escapeHtml(post.title) +
        '" /></a>'
      : '';
    var labelsHtml = post.labels.length
      ? '<div class="ns-post-footer-nav__row ns-search-card__cats">' +
        '<span aria-hidden="true" class="ns-post-footer-nav__icon">' +
        '<svg fill="currentColor" height="18" viewBox="0 0 24 24" width="18">' +
        '<path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/>' +
        '</svg></span>' +
        '<span class="ns-post-footer-nav__links">' +
        post.labels
          .map(function (lbl) {
            return (
              '<a href="/search/label/' +
              encodeURIComponent(lbl) +
              '">' +
              escapeHtml(lbl) +
              '</a>'
            );
          })
          .join(', ') +
        '</span></div>'
      : '';

    return (
      '<article class="ns-search-card">' +
      '<h2 class="ns-search-card__title"><a href="' +
      escapeHtml(post.url) +
      '">' +
      escapeHtml(post.title) +
      '</a></h2>' +
      '<div class="ns-single-meta"><time>' +
      escapeHtml(post.date) +
      '</time><span>by</span><a class="ns-single-meta__author" href="' +
      escapeHtml(aboutUrl) +
      '">' +
      escapeHtml(authorName) +
      '</a></div>' +
      img +
      '<p class="ns-search-card__excerpt">' +
      escapeHtml(post.excerpt) +
      '</p>' +
      labelsHtml +
      '</article>'
    );
  }

  function buildNumberedPagerHtml(currentPage, total, perPage, extraParams) {
    if (!total || total <= perPage) return '';
    var totalPages = Math.ceil(total / perPage);
    var parts = [];
    var baseUrl = window.location.pathname;
    var baseParams = new URLSearchParams(extraParams || window.location.search);
    baseParams.set('max-results', String(perPage));

    function pageHref(num) {
      var p = new URLSearchParams(baseParams.toString());
      p.set('page', String(num));
      return baseUrl + '?' + p.toString();
    }

    if (currentPage > 1) {
      parts.push('<a class="ns-page-btn" href="' + pageHref(currentPage - 1) + '">Previous</a>');
    }

    for (var i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || Math.abs(i - currentPage) <= 1) {
        if (i === currentPage) {
          parts.push('<span class="ns-page-btn is-current">' + i + '</span>');
        } else {
          parts.push('<a class="ns-page-btn" href="' + pageHref(i) + '">' + i + '</a>');
        }
      } else if (i === currentPage - 2 || i === currentPage + 2) {
        parts.push('<span class="ns-page-dots">...</span>');
      }
    }

    if (currentPage < totalPages) {
      parts.push('<a class="ns-page-btn" href="' + pageHref(currentPage + 1) + '">Next</a>');
    }

    return parts.join('');
  }

  /* ------------------------------------------------------------------------
     Archive / Label / Blog Client-Side Numbered Pagination
     ------------------------------------------------------------------------ */
  function initPagination() {
    var pager = document.querySelector('[data-ns-pagination]');
    if (!pager) return;

    var mode = pager.getAttribute('data-ns-pagination');
    var label = pager.getAttribute('data-ns-label') || getLabelFromPath();
    var perPage = parseInt(pager.getAttribute('data-ns-per-page') || '20', 10);
    var grid = document.getElementById('ns-archive-grid');

    if (window.__NS_PREVIEW_MODE__) {
      return;
    }

    if (mode === 'archive') {
      var currentPage = Math.max(
        1,
        parseInt(new URLSearchParams(window.location.search).get('page') || '1', 10)
      );

      fetchFeed(label, perPage, (currentPage - 1) * perPage + 1).then(function (res) {
        var pagerHtml = buildNumberedPagerHtml(currentPage, res.total, perPage);
        if (!pagerHtml) {
          pager.hidden = true;
          return;
        }
        if (grid && currentPage > 1 && res.posts.length) {
          grid.innerHTML = res.posts.map(buildArchiveCard).join('');
        }
        pager.innerHTML = pagerHtml;
        pager.hidden = false;
      });
    }
  }

  /* ------------------------------------------------------------------------
     Fallback Content Renderer (when Blogger layout cache omits Blog1 output)
     ------------------------------------------------------------------------ */
  function renderFallbackNotFound(root, msg) {
    root.innerHTML =
      '<div class="ns-error-main">' +
      '<div class="ns-error-inner">' +
      '<h1 class="ns-error-code">404</h1>' +
      '<h2 class="ns-error-heading">We couldn&#39;t find that page.</h2>' +
      '<p class="ns-error-text">' +
      escapeHtml(msg || 'The page may have moved or been removed. Search for what you need below or return to the homepage.') +
      '</p>' +
      '<form action="/search" class="ns-inline-search-form" method="get" role="search">' +
      '<input aria-label="Search articles" name="q" placeholder="Search articles..." type="search" />' +
      '<button type="submit">Search</button>' +
      '</form>' +
      '<div class="ns-error-cta">' +
      '<a class="ns-hard-shadow-btn" href="/">Back to Homepage</a>' +
      '</div></div></div>';
  }

  function renderFallbackSinglePost(root, post, prevPost, nextPost) {
    var authorName = (CONFIG.brand && CONFIG.brand.authorName) || 'BM Asoshido';
    var aboutUrl = (CONFIG.routes && CONFIG.routes.aboutPage) || '/p/about-us.html';
    var email = (CONFIG.brand && CONFIG.brand.email) || 'contact@pennybloom.com';
    var pinterest = (CONFIG.brand && CONFIG.brand.pinterestUrl) || 'https://pinterest.com';
    var selfie = (CONFIG.images && CONFIG.images.founderPortrait) || '';
    var primaryLabel = post.labels.length ? post.labels[0] : '';

    var breadcrumbLabel = primaryLabel
      ? '<span class="ns-breadcrumbs__sep">&#187;</span><a href="/search/label/' +
        encodeURIComponent(primaryLabel) +
        '">' +
        escapeHtml(primaryLabel) +
        '</a>'
      : '';

    var featuredHtml = post.thumb
      ? '<figure class="ns-single-featured"><img src="' +
        escapeHtml(post.thumb) +
        '" alt="' +
        escapeHtml(post.title) +
        '" itemprop="image" /></figure>'
      : '';

    var categoriesRow = post.labels.length
      ? '<div class="ns-post-footer-nav__row">' +
        '<span aria-hidden="true" class="ns-post-footer-nav__icon">' +
        '<svg fill="currentColor" height="18" viewBox="0 0 24 24" width="18">' +
        '<path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/>' +
        '</svg></span><span class="ns-post-footer-nav__links">' +
        post.labels
          .map(function (lbl) {
            return (
              '<a href="/search/label/' +
              encodeURIComponent(lbl) +
              '">' +
              escapeHtml(lbl) +
              '</a>'
            );
          })
          .join(', ') +
        '</span></div>'
      : '';

    var prevRow = prevPost
      ? '<div class="ns-post-footer-nav__row">' +
        '<span aria-hidden="true" class="ns-post-footer-nav__icon">' +
        '<svg fill="none" height="16" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" viewBox="0 0 24 24" width="16"><polyline points="15 18 9 12 15 6"/></svg>' +
        '</span><a class="ns-post-footer-nav__links" href="' +
        escapeHtml(prevPost.url) +
        '">Previous Post</a></div>'
      : '';

    var nextRow = nextPost
      ? '<div class="ns-post-footer-nav__row">' +
        '<span aria-hidden="true" class="ns-post-footer-nav__icon">' +
        '<svg fill="none" height="16" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" viewBox="0 0 24 24" width="16"><polyline points="9 18 15 12 9 6"/></svg>' +
        '</span><a class="ns-post-footer-nav__links" href="' +
        escapeHtml(nextPost.url) +
        '">Next Post</a></div>'
      : '';

    var authorImgHtml = selfie
      ? '<figure class="ns-single-author-box__photo"><img src="' +
        escapeHtml(selfie) +
        '" alt="' +
        escapeHtml(authorName) +
        '" /></figure>'
      : '';

    root.innerHTML =
      '<div class="ns-single-main">' +
      '<article class="ns-single-article" itemscope="itemscope" itemtype="https://schema.org/BlogPosting">' +
      '<nav aria-label="Breadcrumb" class="ns-breadcrumbs">' +
      '<a href="/">Home</a>' +
      breadcrumbLabel +
      '<span class="ns-breadcrumbs__sep">&#187;</span>' +
      '<span>' + escapeHtml(post.title) + '</span>' +
      '</nav>' +
      '<h1 class="ns-single-title" itemprop="headline">' + escapeHtml(post.title) + '</h1>' +
      '<div class="ns-single-meta"><time itemprop="datePublished">' +
      escapeHtml(post.date) +
      '</time><span>by</span><a class="ns-single-meta__author" href="' +
      escapeHtml(aboutUrl) +
      '" itemprop="author">' +
      escapeHtml(authorName) +
      '</a></div>' +
      featuredHtml +
      '<div aria-label="Share this article" class="ns-share-row" data-share-url="' +
      escapeHtml(post.url) +
      '" data-share-title="' +
      escapeHtml(post.title) +
      '" data-share-image="' +
      escapeHtml(post.thumb) +
      '">' +
      '<a aria-label="Share on Facebook" class="ns-share-btn ns-share-btn--facebook" data-share-net="facebook" href="#" rel="noopener noreferrer" target="_blank">' +
      '<svg aria-hidden="true" fill="currentColor" height="16" viewBox="0 0 24 24" width="16"><path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z"/></svg></a>' +
      '<a aria-label="Share on Pinterest" class="ns-share-btn ns-share-btn--pinterest" data-share-net="pinterest" href="#" rel="noopener noreferrer" target="_blank">' +
      '<svg aria-hidden="true" fill="currentColor" height="16" viewBox="0 0 24 24" width="16"><path d="M12 2C6.48 2 2 6.48 2 12c0 4.24 2.65 7.86 6.39 9.29-.09-.78-.17-1.98.04-2.83.18-.77 1.22-5.17 1.22-5.17s-.31-.62-.31-1.54c0-1.45.84-2.53 1.88-2.53.89 0 1.32.67 1.32 1.47 0 .9-.57 2.24-.87 3.48-.25 1.04.52 1.88 1.54 1.88 1.85 0 3.27-1.95 3.27-4.76 0-2.49-1.79-4.23-4.34-4.23-2.96 0-4.69 2.22-4.69 4.51 0 .89.34 1.85.77 2.37.08.1.1.19.07.3-.08.33-.26 1.04-.29 1.19-.05.19-.15.23-.35.14-1.31-.61-2.13-2.52-2.13-4.06 0-3.31 2.4-6.35 6.93-6.35 3.64 0 6.47 2.59 6.47 6.06 0 3.61-2.28 6.52-5.44 6.52-1.06 0-2.06-.55-2.4-1.2l-.65 2.49c-.24.91-.88 2.05-1.31 2.75.99.31 2.04.47 3.13.47 5.52 0 10-4.48 10-10S17.52 2 12 2z"/></svg></a>' +
      '<a aria-label="Share on X" class="ns-share-btn ns-share-btn--x" data-share-net="x" href="#" rel="noopener noreferrer" target="_blank">' +
      '<svg aria-hidden="true" fill="currentColor" height="15" viewBox="0 0 24 24" width="15"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg></a>' +
      '</div>' +
      '<div class="ns-single-content" itemprop="articleBody">' +
      sanitizeBodyHtml(post.content) +
      '</div>' +
      '<div class="ns-post-footer-nav">' + categoriesRow + prevRow + nextRow + '</div>' +
      '<aside aria-label="About BM Asoshido" class="ns-single-author-box">' +
      authorImgHtml +
      '<p class="ns-single-author-box__bio"><strong>' + escapeHtml(authorName) + '</strong> is the founder of PennyBloom, an independent personal finance publication exploring money, financial behaviour and the decisions that shape people&#39;s financial lives. Combining personal experiences, research, financial analysis and practical perspectives, PennyBloom encourages more informed conversations about money. <a href="' + escapeHtml(aboutUrl) + '">Learn More!</a></p>' +
      '<div class="ns-single-author-box__socials">' +
      '<a aria-label="Pinterest" class="ns-single-author-box__social-btn" href="' + escapeHtml(pinterest) + '" rel="noopener noreferrer" target="_blank">' +
      '<svg aria-hidden="true" fill="currentColor" height="18" viewBox="0 0 24 24" width="18"><path d="M12 2C6.48 2 2 6.48 2 12c0 4.24 2.65 7.86 6.39 9.29-.09-.78-.17-1.98.04-2.83.18-.77 1.22-5.17 1.22-5.17s-.31-.62-.31-1.54c0-1.45.84-2.53 1.88-2.53.89 0 1.32.67 1.32 1.47 0 .9-.57 2.24-.87 3.48-.25 1.04.52 1.88 1.54 1.88 1.85 0 3.27-1.95 3.27-4.76 0-2.49-1.79-4.23-4.34-4.23-2.96 0-4.69 2.22-4.69 4.51 0 .89.34 1.85.77 2.37.08.1.1.19.07.3-.08.33-.26 1.04-.29 1.19-.05.19-.15.23-.35.14-1.31-.61-2.13-2.52-2.13-4.06 0-3.31 2.4-6.35 6.93-6.35 3.64 0 6.47 2.59 6.47 6.06 0 3.61-2.28 6.52-5.44 6.52-1.06 0-2.06-.55-2.4-1.2l-.65 2.49c-.24.91-.88 2.05-1.31 2.75.99.31 2.04.47 3.13.47 5.52 0 10-4.48 10-10S17.52 2 12 2z"/></svg></a>' +
      '<a aria-label="Email PennyBloom" class="ns-single-author-box__social-btn" href="mailto:' + escapeHtml(email) + '">' +
      '<svg aria-hidden="true" fill="none" height="18" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24" width="18"><rect height="16" rx="2" width="20" x="2" y="4"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg></a>' +
      '</div></aside>' +
      '</article>' +
      '<section aria-label="Related Posts" class="ns-related-posts"><div class="ns-related-posts__inner">' +
      '<ul class="ns-related-posts__list" id="ns-related-posts-list" data-ns-label="' +
      escapeHtml(primaryLabel) +
      '" data-ns-current-url="' +
      escapeHtml(post.url) +
      '"></ul></div></section>' +
      '</div>';

    document.title = post.title + ' — Narc Spotlight';
    initShareButtons();
    initSinglePost();
  }

  function renderFallbackArchive(root, title, res, currentPage, perPage) {
    var cardsHtml = res.posts.length
      ? res.posts.map(buildArchiveCard).join('')
      : '<p class="ns-feed-empty">No posts have been published here yet.</p>';
    var pagerHtml = buildNumberedPagerHtml(currentPage, res.total, perPage);
    root.innerHTML =
      '<div class="ns-archive-main">' +
      '<header class="ns-archive-header"><div class="ns-archive-header__inner">' +
      '<h1 class="ns-archive-header__title">' + escapeHtml(title) + '</h1>' +
      '</div></header>' +
      '<section class="ns-archive-section"><div class="ns-archive-frame">' +
      '<div class="ns-archive-grid" id="ns-archive-grid">' + cardsHtml + '</div></div>' +
      (pagerHtml
        ? '<nav aria-label="Pagination" class="ns-archive-pagination">' + pagerHtml + '</nav>'
        : '') +
      '</section></div>';
    document.title = title + ' — Narc Spotlight';
  }

  function renderFallbackSearch(root, query, res, currentPage, perPage) {
    var bodyHtml = '';
    if (!res.posts.length) {
      bodyHtml =
        '<div class="ns-search-empty-card">' +
        '<p class="ns-error-text">Sorry, no articles matched your search. Try searching for another keyword below.</p>' +
        '<form action="/search" class="ns-inline-search-form" method="get" role="search">' +
        '<input aria-label="Search Narc Spotlight" name="q" placeholder="Search Narc Spotlight..." type="search" value="' + escapeHtml(query) + '" />' +
        '<button type="submit">Search</button></form></div>';
    } else {
      var pagerHtml = buildNumberedPagerHtml(currentPage, res.total, perPage);
      bodyHtml =
        '<div class="ns-search-list">' + res.posts.map(buildSearchCard).join('') + '</div>' +
        (pagerHtml
          ? '<nav aria-label="Search pagination" class="ns-search-pagination">' + pagerHtml + '</nav>'
          : '');
    }

    root.innerHTML =
      '<div class="ns-search-main">' +
      '<div class="ns-search-header-card">' +
      '<h1 class="ns-search-title">Search Results for: ' + escapeHtml(query) + '</h1>' +
      '</div>' +
      bodyHtml +
      '</div>';
    document.title = 'Search Results for: ' + query + ' — Narc Spotlight';
  }

  function initContentFallback() {
    if (window.__NS_PREVIEW_MODE__) return;

    var hasRenderedContent = document.querySelector(
      '.ns-hero, .ns-error-main, .ns-single-article, .ns-archive-main, .ns-search-main'
    );
    if (hasRenderedContent) return;

    var root = document.getElementById('ns-fallback-root');
    if (!root) return;

    var path = window.location.pathname || '/';
    var params = new URLSearchParams(window.location.search);
    var perPage = (CONFIG.feeds && CONFIG.feeds.postsPerPage) || 20;
    var currentPage = Math.max(1, parseInt(params.get('page') || '1', 10));
    var startIndex = (currentPage - 1) * perPage + 1;

    // Static page (/p/slug.html)
    if (/^\/p\/[^/]+\.html$/i.test(path)) {
      root.innerHTML = '<div class="ns-single-main"><p class="ns-feed-empty">Loading page...</p></div>';
      fetchPagesFeed(50).then(function (res) {
        var page = null;
        for (var i = 0; i < res.posts.length; i++) {
          if (res.posts[i].pathname.toLowerCase() === path.toLowerCase()) {
            page = res.posts[i];
            break;
          }
        }
        if (!page) {
          renderFallbackNotFound(root);
          return;
        }
        root.innerHTML =
          '<div class="ns-single-main">' +
          '<article class="ns-single-article ns-page-article">' +
          '<h1 class="ns-single-title ns-page-title">' + escapeHtml(page.title) + '</h1>' +
          '<div class="ns-single-content ns-page-content">' + sanitizeBodyHtml(page.content) + '</div>' +
          '</article></div>';
        document.title = page.title + ' — Narc Spotlight';
      });
      return;
    }

    // Single post (/YYYY/MM/slug.html)
    if (/^\/\d{4}\/\d{2}\/[^/]+\.html$/i.test(path)) {
      root.innerHTML = '<div class="ns-single-main"><p class="ns-feed-empty">Loading article...</p></div>';
      fetchFeed('', 150, 1).then(function (res) {
        var idx = -1;
        for (var i = 0; i < res.posts.length; i++) {
          if (res.posts[i].pathname.toLowerCase() === path.toLowerCase()) {
            idx = i;
            break;
          }
        }
        if (idx === -1) {
          renderFallbackNotFound(root);
          return;
        }
        var nextPost = idx > 0 ? res.posts[idx - 1] : null;
        var prevPost = idx < res.posts.length - 1 ? res.posts[idx + 1] : null;
        renderFallbackSinglePost(root, res.posts[idx], prevPost, nextPost);
      });
      return;
    }

    // Label archive (/search/label/<label>)
    if (/^\/search\/label\//.test(path)) {
      var label = getLabelFromPath();
      root.innerHTML = '<div class="ns-archive-main"><p class="ns-feed-empty">Loading articles...</p></div>';
      fetchFeed(label, perPage, startIndex).then(function (res) {
        renderFallbackArchive(root, label || 'Blogs', res, currentPage, perPage);
      });
      return;
    }

    // Keyword search (/search?q=...) or blog index (/search?max-results=20)
    if (path === '/search') {
      var q = (params.get('q') || '').trim();
      if (q) {
        root.innerHTML = '<div class="ns-search-main"><p class="ns-feed-empty">Searching...</p></div>';
        fetchFeed('', perPage, startIndex, q).then(function (res) {
          renderFallbackSearch(root, q, res, currentPage, perPage);
        });
      } else {
        root.innerHTML = '<div class="ns-archive-main"><p class="ns-feed-empty">Loading articles...</p></div>';
        fetchFeed('', perPage, startIndex).then(function (res) {
          renderFallbackArchive(root, 'Blogs', res, currentPage, perPage);
        });
      }
      return;
    }

    // Monthly archive (/YYYY/MM/)
    var archiveMatch = /^\/(\d{4})\/(\d{2})\/?$/.exec(path);
    if (archiveMatch) {
      var year = archiveMatch[1];
      var monthNames = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
      ];
      var mIdx = parseInt(archiveMatch[2], 10) - 1;
      var archiveTitle = (monthNames[mIdx] || archiveMatch[2]) + ' ' + year;
      root.innerHTML = '<div class="ns-archive-main"><p class="ns-feed-empty">Loading archive...</p></div>';
      fetchFeed('', 150, 1).then(function (res) {
        var prefix = '/' + year + '/' + archiveMatch[2] + '/';
        var filtered = res.posts.filter(function (p) {
          return p.pathname.indexOf(prefix) === 0;
        });
        renderFallbackArchive(
          root,
          archiveTitle,
          { posts: filtered, total: filtered.length },
          1,
          perPage
        );
      });
    }
  }

  function ready() {
    initHeader();
    initNewsletter();
    initShareButtons();
    initHybridLovedSection();
    initHomeFeeds();
    initSinglePost();
    initPagination();
    initContentFallback();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ready, { once: true });
  } else {
    ready();
  }
})();
