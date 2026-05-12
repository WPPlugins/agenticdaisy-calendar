/**
 * WebCalendar Mini Calendar Widget
 *
 * Vanilla JS — no React or build tooling needed.
 * Self-initializing: finds all .webcal-mini-calendar containers on DOMContentLoaded.
 */
(function () {
  'use strict';

  var DAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  function initMiniCalendar(container) {
    var restUrl     = container.getAttribute('data-rest-url') || '';
    var nonce       = container.getAttribute('data-nonce') || '';
    var calendarUrl = container.getAttribute('data-calendar-url') || '';
    var now         = new Date();
    var year        = now.getFullYear();
    var month       = now.getMonth(); // 0-indexed
    var eventDays   = {};

    function pad(n) {
      return n < 10 ? '0' + n : '' + n;
    }

    function fetchEvents() {
      var start = new Date(year, month, 1);
      var end   = new Date(year, month + 1, 0); // last day of month
      var startStr = start.toISOString();
      var endStr   = new Date(year, month + 1, 0, 23, 59, 59).toISOString();

      var url = restUrl
        + '?start_date=' + encodeURIComponent(startStr)
        + '&end_date=' + encodeURIComponent(endStr)
        + '&_wpnonce=' + encodeURIComponent(nonce)
        + '&per_page=1000';

      var xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.setRequestHeader('X-WP-Nonce', nonce);
      xhr.onload = function () {
        eventDays = {};
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            var events = JSON.parse(xhr.responseText);
            for (var i = 0; i < events.length; i++) {
              var dateStr = events[i].start || '';
              var d = new Date(dateStr);
              if (!isNaN(d.getTime()) && d.getMonth() === month && d.getFullYear() === year) {
                eventDays[d.getDate()] = true;
              }
            }
          } catch (e) { /* bad JSON — widget shows no dots */ }
        }
        render();
      };
      xhr.onerror = function () {
        eventDays = {};
        render();
      };
      xhr.send();
    }

    function render() {
      var html = '';

      // Navigation header
      var monthName = new Date(year, month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
      html += '<div class="webcal-mini-calendar__nav">';
      html += '<button class="webcal-mini-calendar__prev" aria-label="Previous month">&lsaquo;</button>';
      html += '<span class="webcal-mini-calendar__month">' + escapeHtml(monthName) + '</span>';
      html += '<button class="webcal-mini-calendar__next" aria-label="Next month">&rsaquo;</button>';
      html += '</div>';

      // Day-of-week headers
      html += '<div class="webcal-mini-calendar__grid">';
      for (var h = 0; h < 7; h++) {
        html += '<div class="webcal-mini-calendar__header">' + DAY_LABELS[h] + '</div>';
      }

      // Calendar days
      var firstDay   = new Date(year, month, 1).getDay(); // 0=Sunday
      var daysInMonth = new Date(year, month + 1, 0).getDate();

      // Empty cells before first day
      for (var e = 0; e < firstDay; e++) {
        html += '<div class="webcal-mini-calendar__day webcal-mini-calendar__day--empty"></div>';
      }

      var today     = new Date();
      var isThisMonth = today.getFullYear() === year && today.getMonth() === month;

      for (var day = 1; day <= daysInMonth; day++) {
        var classes = 'webcal-mini-calendar__day';
        var hasEvents = !!eventDays[day];
        if (hasEvents) {
          classes += ' webcal-mini-calendar__day--has-events';
        }
        if (isThisMonth && today.getDate() === day) {
          classes += ' webcal-mini-calendar__day--today';
        }

        if (hasEvents && calendarUrl) {
          var dateParam = year + '-' + pad(month + 1) + '-' + pad(day);
          var href = calendarUrl + (calendarUrl.indexOf('?') !== -1 ? '&' : '?') + 'date=' + dateParam;
          html += '<a class="' + classes + '" href="' + escapeAttr(href) + '">' + day + '</a>';
        } else {
          html += '<div class="' + classes + '">' + day + '</div>';
        }
      }

      html += '</div>'; // grid

      container.innerHTML = html;

      // Bind nav buttons
      var prevBtn = container.querySelector('.webcal-mini-calendar__prev');
      var nextBtn = container.querySelector('.webcal-mini-calendar__next');
      if (prevBtn) {
        prevBtn.addEventListener('click', function () {
          month--;
          if (month < 0) { month = 11; year--; }
          fetchEvents();
        });
      }
      if (nextBtn) {
        nextBtn.addEventListener('click', function () {
          month++;
          if (month > 11) { month = 0; year++; }
          fetchEvents();
        });
      }
    }

    function escapeHtml(str) {
      var div = document.createElement('div');
      div.appendChild(document.createTextNode(str));
      return div.innerHTML;
    }

    function escapeAttr(str) {
      return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    // Initial load
    fetchEvents();
  }

  function init() {
    var containers = document.querySelectorAll('.webcal-mini-calendar');
    for (var i = 0; i < containers.length; i++) {
      initMiniCalendar(containers[i]);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
