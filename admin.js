'use strict';

const adminDashboard = (() => {
  const tabs = [
    ['overview', 'grid', 'نمای کلی'],
    ['regions', 'pin', 'اطلاعات مناطق'],
    ['conversations', 'chat', 'گفت‌وگوها'],
    ['education', 'book', 'آموزش‌ها'],
    ['settings', 'shield', 'تنظیمات سامانه']
  ];
  const pendingStatus = 'نیازمند بررسی';
  const dateOptions = { timeZone:'Asia/Tehran' };
  const dateLabel = new Intl.DateTimeFormat('fa-IR', { ...dateOptions, day:'numeric', month:'short', year:'numeric' });
  const dayLabel = new Intl.DateTimeFormat('fa-IR', { ...dateOptions, day:'numeric', month:'short' });
  const dayKey = new Intl.DateTimeFormat('sv-SE', dateOptions);
  const day = 86400 * 1000;
  let activeTab = 'overview';
  let province = 'all';
  let period = 'all';
  let status = 'all';
  let search = '';
  let sort = { key:'date', direction:'descending' };
  let report;

  function asDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? null : date;
  }

  function dateText(value) {
    const date = asDate(value);
    return date ? dateLabel.format(date) : 'ثبت نشده';
  }

  function normalize(value) {
    return normalizeSearch(String(value ?? '')).replace(/\s+/g, ' ');
  }

  function dayStart(value) {
    return Date.parse(dayKey.format(value) + 'T12:00:00Z');
  }

  function lastDay(rows) {
    const dates = rows.map(r => asDate(r.createdAt)).filter(Boolean);
    return dayStart(dates.length ? new Date(Math.max(...dates)) : new Date());
  }

  function records(rows) {
    const cutoff = period === 'all' ? -Infinity : dayStart(new Date()) - (Number(period) - 1) * day;
    const terms = normalize(search);
    return rows.filter(r => {
      const date = asDate(r.createdAt);
      return (province === 'all' || r.province === province)
        && (status === 'all' || (r.status === pendingStatus ? 'pending' : 'reviewed') === status)
        && (period === 'all' || date && dayStart(date) >= cutoff)
        && (!terms || normalize([r.location, r.province, r.category, r.challenges].join(' ')).includes(terms));
    }).sort((a,b) => {
      const value = sort.key === 'date'
        ? (asDate(a.createdAt)?.valueOf() || 0) - (asDate(b.createdAt)?.valueOf() || 0)
        : String(a.location).localeCompare(String(b.location), 'fa');
      return sort.direction === 'ascending' ? value : -value;
    });
  }

  function options(values, selected) {
    return values.map(([value, name]) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(name)}</option>`).join('');
  }

  function filters(rows) {
    const provinces = [...new Set(rows.map(r => r.province).filter(Boolean))].sort((a,b) => a.localeCompare(b,'fa'));
    return `<div class="ops-filters" role="group" aria-label="فیلترهای گزارش">
      <label class="ops-search"><span>جست‌وجو</span><span class="ops-search-field">${icon('search')}<input id="ops-search" type="search" placeholder="منطقه، ظرفیت یا چالش" value="${esc(search)}"></span></label>
      <label><span>استان</span><select id="ops-province">${options([['all','همهٔ استان‌ها'],...provinces.map(p=>[p,p])],province)}</select></label>
      <label><span>بازهٔ ثبت</span><select id="ops-period">${options([['all','همهٔ زمان‌ها'],['3','سه روز گذشته'],['7','هفت روز گذشته'],['30','سی روز گذشته']],period)}</select></label>
      <label><span>وضعیت بررسی</span><select id="ops-status">${options([['all','همهٔ وضعیت‌ها'],['pending','نیازمند بررسی'],['reviewed','بررسی‌شده']],status)}</select></label>
      <button type="button" class="ops-button ops-reset" data-ops-reset>پاک کردن فیلترها</button>
    </div>`;
  }

  function navigation() {
    return `<aside class="ops-sidebar">
      <a class="ops-brand" href="#/" aria-label="فرصت‌یاب، صفحهٔ اصلی"><span class="ops-brand-icon">${icon('sprout')}</span><span><b>فرصت‌یاب</b><small>پنل مدیریت</small></span></a>
      <nav class="ops-nav" aria-label="منوی پنل مدیریت">
        ${tabs.map(([id, symbol, label])=>`<button type="button" data-ops-tab="${id}"${activeTab === id ? ' aria-current="page"' : ''}>${icon(symbol)}<span>${label}</span></button>`).join('')}
      </nav>
      <a class="ops-back" href="#/">${icon('logout')} بازگشت به سایت</a>
    </aside>`;
  }

  function statusLabel(r) {
    return `<span class="ops-status ${r.status === pendingStatus ? 'ops-pending' : 'ops-reviewed'}">${esc(r.status)}</span>`;
  }

  function empty(text) {
    return `<div class="ops-empty">${icon('search')}<p>${text}</p></div>`;
  }

  function kpis(rows) {
    const pending = rows.filter(r=>r.status === pendingStatus).length;
    const entries = [
      ['pin', 'رکورد منطقه‌ای', rows.length, 'در گزارش فعلی', 'blue'],
      ['grid', 'استان دارای رکورد', new Set(rows.map(r=>r.province).filter(Boolean)).size, 'پوشش جغرافیایی', 'violet'],
      ['file', 'نیازمند بررسی', pending, 'در صف بازبینی', 'amber'],
      ['check', 'بررسی‌شده', rows.length - pending, 'رکوردهای بررسی‌شده', 'green']
    ];
    return `<div class="ops-kpis" aria-label="شاخص‌های گزارش">
      ${entries.map(([symbol,name,count,hint,tone])=>`<article class="ops-kpi"><div class="ops-kpi-heading"><h2>${name}</h2><span class="ops-kpi-icon ops-${tone}">${icon(symbol)}</span></div><strong>${fa(count)}</strong><small>${hint}</small></article>`).join('')}
    </div>`;
  }

  function trend(rows, allRows) {
    const end = lastDay(allRows);
    const dates = Array.from({length:7}, (_,i)=>new Date(end - (6-i)*day));
    const counts = new Map();
    rows.forEach(r=>{
      const date = asDate(r.createdAt);
      if (date) {
        const key = dayKey.format(date);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    });
    const days = dates.map(date=>({ label:dayLabel.format(date), count:counts.get(dayKey.format(date)) || 0 }));
    const max = Math.max(4, Math.ceil(Math.max(...days.map(d=>d.count))/4)*4);
    return `<section class="ops-panel ops-trend" aria-labelledby="ops-trend-title">
      <div class="ops-panel-head"><div><h2 id="ops-trend-title">روند ثبت اطلاعات</h2><p>هفت روز منتهی به آخرین ثبت</p></div><span class="ops-legend">رکورد</span></div>
      <div class="ops-chart" role="img" aria-label="${esc(days.map(d=>`${d.label}، ${fa(d.count)} رکورد`).join('؛ '))}">
        <div class="ops-scale" aria-hidden="true">${[4,3,2,1,0].map(n=>`<span>${fa(max*n/4)}</span>`).join('')}</div>
        <div class="ops-plot" aria-hidden="true">${days.map(d=>`<div class="ops-bar-slot" title="${esc(d.label)} · ${fa(d.count)} رکورد"><div class="ops-bar" style="--height:${d.count/max*100}%;"><span>${fa(d.count)}</span></div><span class="ops-date">${d.label}</span></div>`).join('')}</div>
      </div>
    </section>`;
  }

  function categories(rows) {
    const counts = new Map();
    rows.forEach(r=>counts.set(r.category,(counts.get(r.category) || 0)+1));
    const categories = [...counts].sort((a,b)=>b[1]-a[1]);
    return `<section class="ops-panel ops-breakdown" aria-labelledby="ops-category-title">
      <div class="ops-panel-head"><div><h2 id="ops-category-title">ظرفیت‌های منطقه‌ای</h2><p>توزیع رکوردها بر اساس دسته</p></div><span class="ops-total">${fa(rows.length)} رکورد</span></div>
      ${categories.length ? `<ul class="ops-distribution">${categories.map(([name,count])=>{
        const percentage = Math.round(count/rows.length*100);
        return `<li><div><span>${esc(name)}</span><b>${fa(count)} <small>· ${fa(percentage)}٪</small></b></div><span class="ops-meter" aria-hidden="true"><i style="width:${percentage}%"></i></span></li>`;
      }).join('')}</ul>` : empty('در این فیلتر ظرفیتی ثبت نشده است.') }
    </section>`;
  }

  function sortHeading(key, label) {
    const selected = sort.key === key;
    return `<th scope="col" aria-sort="${selected ? sort.direction : 'none'}"><button type="button" class="ops-sort" data-ops-sort="${key}">${label}<span aria-hidden="true">${selected ? sort.direction === 'ascending' ? '↑' : '↓' : '↕'}</span></button></th>`;
  }

  function regionalTable(rows, compact = false) {
    const title = compact ? 'رکوردهای منطقه‌ای' : 'اطلاعات ساختاریافتهٔ مناطق';
    const shown = compact ? rows.slice(0,5) : rows;
    return `<section class="ops-panel ops-table-panel" aria-labelledby="ops-table-title">
      <div class="ops-panel-head"><div><h2 id="ops-table-title">${title}</h2><p>${fa(shown.length)} از ${fa(rows.length)} رکورد در این گزارش</p></div>
        ${compact ? '<button type="button" class="ops-button" data-ops-tab="regions">همهٔ رکوردها</button>' : ''}
      </div>
      ${shown.length ? `<div class="ops-table-wrap" role="region" aria-label="${title}" tabindex="0"><table class="ops-table">
        <thead><tr>${sortHeading('location','منطقه')}<th scope="col">استان</th><th scope="col">ظرفیت</th><th scope="col">وضعیت</th>${sortHeading('date','تاریخ ثبت')}<th scope="col">جزئیات</th></tr></thead>
        <tbody>${shown.map(r=>`<tr><th scope="row"><strong>${esc(r.location)}</strong><small>${esc(r.challenges || 'چالشی ثبت نشده است')}</small></th><td>${esc(r.province)}</td><td>${esc(r.category)}</td><td>${statusLabel(r)}</td><td class="ops-date-cell">${dateText(r.createdAt)}</td><td><button class="ops-icon-button" data-record="${esc(r.id)}" type="button" aria-label="جزئیات ${esc(r.location)}">${icon('eye')}</button></td></tr>`).join('')}</tbody>
      </table></div>` : empty('رکوردی با فیلترهای فعلی پیدا نشد.') }
    </section>`;
  }

  function conversations(rows) {
    return `<section class="ops-panel ops-table-panel" aria-labelledby="ops-conversations-title">
      <div class="ops-panel-head"><div><h2 id="ops-conversations-title">خلاصهٔ گفت‌وگوهای تکمیل‌شده</h2><p>${fa(rows.length)} گفت‌وگو</p></div></div>
      ${rows.length ? `<div class="ops-table-wrap" role="region" aria-label="گفت‌وگوهای تکمیل‌شده" tabindex="0"><table class="ops-table">
        <thead><tr>${sortHeading('location','منطقه')}${sortHeading('date','تاریخ ثبت')}<th scope="col">منبع</th><th scope="col">وضعیت</th><th scope="col">جزئیات</th></tr></thead>
        <tbody>${rows.map(r=>`<tr><th scope="row">${esc(r.location)}</th><td class="ops-date-cell">${dateText(r.createdAt)}</td><td>${r.demo ? 'خلاصهٔ نمونه' : 'گفت‌وگوی این مرورگر'}</td><td>${statusLabel(r)}</td><td><button class="ops-icon-button" data-record="${esc(r.id)}" type="button" aria-label="جزئیات گفت‌وگوی ${esc(r.location)}">${icon('eye')}</button></td></tr>`).join('')}</tbody>
      </table></div>` : empty('گفت‌وگویی با فیلترهای فعلی پیدا نشد.')}
    </section>`;
  }

  function education(courses, enrollments) {
    return `<section class="ops-panel ops-table-panel" aria-labelledby="ops-learning-title"><div class="ops-panel-head"><div><h2 id="ops-learning-title">فهرست آموزش‌ها</h2><p>${fa(courses.length)} دوره در کاتالوگ</p></div></div>
      <div class="ops-table-wrap" role="region" aria-label="جدول آموزش‌ها" tabindex="0"><table class="ops-table">
        <thead><tr><th scope="col">دوره</th><th scope="col">دسته</th><th scope="col">سطح</th><th scope="col">مدت</th><th scope="col">پیشرفت این مرورگر</th><th scope="col">دسترسی</th></tr></thead>
        <tbody>${courses.map(c=>`<tr><th scope="row">${esc(c.title)}</th><td>${esc(c.cat)}</td><td>${esc(c.level)}</td><td>${esc(c.time)}</td><td>${c.id in enrollments ? fa(enrollments[c.id])+'٪' : 'ثبت‌نام نشده'}</td><td><a class="ops-button" href="#/course/${c.id}">مشاهدهٔ دوره</a></td></tr>`).join('')}</tbody>
      </table></div>
    </section>`;
  }

  function settings(browserStorage) {
    return `<section class="ops-panel ops-settings"><div class="ops-panel-head"><h2>وضعیت سرویس‌ها</h2></div>
      <dl><div><dt>منبع گزارش</dt><dd>${browserStorage ? 'دادهٔ نمونه و همین مرورگر' : 'دادهٔ نمونه'}</dd></div><div><dt>اتصال اکیان</dt><dd>در پنل نمایشی فعال نیست</dd></div><div><dt>اتصال آموزش همکار</dt><dd>فعال نیست</dd></div></dl>
      <div class="ops-settings-actions"><button type="button" class="ops-button" data-action="export">${icon('download')}دریافت خروجی</button>${browserStorage ? '<button type="button" class="ops-button" data-action="delete-data">حذف داده‌های این مرورگر</button>' : ''}</div>
    </section>`;
  }

  function hasFilters() {
    return ['overview','regions','conversations'].includes(activeTab);
  }

  function reportContent(rows) {
    if (activeTab === 'regions') return regionalTable(rows);
    if (activeTab === 'conversations') return conversations(rows);
    if (activeTab === 'education') return education(report.courses, report.enrollments);
    if (activeTab === 'settings') return settings(report.browserStorage);
    return `${kpis(rows)}<div class="ops-charts">${trend(rows,report.rows)}${categories(rows)}</div>${regionalTable(rows,true)}`;
  }

  function renderDashboard(data) {
    report = data;
    const [, , title] = tabs.find(([key])=>key===activeTab);
    const rows = records(data.rows);
    return `<div class="ops-shell">
      ${navigation()}
      <section class="ops-content">
        <div class="ops-titlebar"><div><span class="ops-scope">پنل مدیریت</span><h1>${title}</h1></div><div class="ops-title-actions">
          <span class="ops-preview">${icon('info')}${data.browserStorage ? 'نمونه و دادهٔ مرورگر' : 'دادهٔ نمونه'}</span>
          <button type="button" class="ops-button ops-export" data-action="export">${icon('download')}دریافت خروجی</button>
        </div></div>
        ${hasFilters() ? filters(data.rows) : ''}
        ${hasFilters() ? `<p class="ops-result" id="ops-result" role="status">${fa(rows.length)} رکورد مطابق فیلتر</p>` : ''}
        <div id="ops-report">${reportContent(rows)}</div>
      </section>
    </div>`;
  }

  function refreshReport() {
    const target = document.querySelector('#ops-report');
    if (!target) return;
    const rows = records(report.rows);
    target.innerHTML = reportContent(rows);
    document.querySelector('#ops-result').textContent = fa(rows.length) + ' رکورد مطابق فیلتر';
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.opsTab) {
      activeTab = button.dataset.opsTab;
      render(false);
      document.querySelector('.ops-nav [aria-current="page"]')?.focus({preventScroll:true});
      if (window.scrollY > 0) window.scrollTo({top:0,behavior:'instant'});
    }
    if (button.hasAttribute('data-ops-reset')) {
      province = period = status = 'all';
      search = '';
      for (const id of ['ops-province','ops-period','ops-status']) document.getElementById(id).value = 'all';
      document.querySelector('#ops-search').value = '';
      refreshReport();
    }
    if (button.dataset.opsSort) {
      const key = button.dataset.opsSort;
      sort = { key, direction:sort.key === key && sort.direction === 'ascending' ? 'descending' : 'ascending' };
      refreshReport();
      document.querySelector(`[data-ops-sort="${key}"]`)?.focus({preventScroll:true});
    }
  });

  document.addEventListener('change', event => {
    const {id,value} = event.target;
    if (id === 'ops-province') province = value;
    else if (id === 'ops-period') period = value;
    else if (id === 'ops-status') status = value;
    else return;
    refreshReport();
  });

  document.addEventListener('input', event => {
    if (event.target.id !== 'ops-search') return;
    search = event.target.value;
    refreshReport();
  });

  return { render:renderDashboard, records };
})();
