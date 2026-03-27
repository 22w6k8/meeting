// Calendar view page
export default async function init() {
  App.renderLayout();
  App.updateBreadcrumb([
    { label: '首页', href: '#/home' },
    { label: '日历视图' },
  ]);

  App.setPageView(`
    <div class="page-header">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
        <div>
          <h1 class="page-title">日历视图</h1>
          <p class="page-subtitle">按周查看会议室预定情况</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <select class="form-select" id="calRoom" style="width:140px">
            <option value="">全部会议室</option>
          </select>
          <button class="btn btn-secondary" id="prevWeekBtn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
              <polyline points="15 18 9 12 15 6"/>
            </svg>
          </button>
          <button class="btn btn-secondary btn-sm" id="thisWeekBtn" style="padding:8px 12px;font-size:13px">本周</button>
          <button class="btn btn-secondary" id="nextWeekBtn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-body" style="padding:0;overflow-x:auto" id="calendarContainer">
        ${App.renderSkeleton('card', 1)}
      </div>
    </div>
  `);

  // 缓存变量
  let currentWeekStart = new Date();
  let allRooms = [];

  // 加载房间列表
  try {
    const res = await api.getRooms({});
    allRooms = res.data;
    const select = document.getElementById('calRoom');
    select.innerHTML = '<option value="">全部会议室</option>' + 
      allRooms.map(r => `<option value="${r.id}">${utils.escapeHtml(r.name)}</option>`).join('');
  } catch (e) {
    console.error('加载房间列表失败', e);
  }

  // 绑定事件
  document.getElementById('prevWeekBtn').addEventListener('click', () => {
    currentWeekStart.setDate(currentWeekStart.getDate() - 7);
    renderCalendar(currentWeekStart, document.getElementById('calRoom')?.value);
  });
  
  document.getElementById('nextWeekBtn').addEventListener('click', () => {
    currentWeekStart.setDate(currentWeekStart.getDate() + 7);
    renderCalendar(currentWeekStart, document.getElementById('calRoom')?.value);
  });
  
  document.getElementById('thisWeekBtn').addEventListener('click', () => {
    currentWeekStart = new Date();
    renderCalendar(currentWeekStart, document.getElementById('calRoom')?.value);
  });
  
  document.getElementById('calRoom')?.addEventListener('change', (e) => {
    renderCalendar(currentWeekStart, e.target.value);
  });

  window.CalendarPage = {
    quickBook(date, time) {
      router.navigate(`/bookings/new?date=${date}&start=${time}`);
    },
    showBookingDetail(id) {
      Toast.info(`预定详情 ID: ${id}`);
    }
  };

  // 初始渲染
  await renderCalendar(currentWeekStart, '');
  
  // 重要：渲染完成后重新绑定菜单按钮
  setTimeout(() => {
    if (window.App && window.App.setupMobileMenu) {
      window.App.setupMobileMenu();
    }
  }, 200);
}

async function renderCalendar(baseDate, roomFilter) {
  const container = document.getElementById('calendarContainer');
  if (!container) return;

  // 显示骨架屏
  container.innerHTML = App.renderSkeleton('card', 1);

  // 使用 setTimeout 让骨架屏先显示
  await new Promise(resolve => setTimeout(resolve, 50));

  // 计算一周的日期范围
  const weekStart = new Date(baseDate);
  weekStart.setDate(baseDate.getDate() - baseDate.getDay());
  weekStart.setHours(0, 0, 0, 0);
  
  const weekDates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    weekDates.push(d);
  }

  // 根据屏幕宽度动态调整时间间隔
  const isMobile = window.innerWidth <= 768;
  const timeSlots = isMobile ? utils.generateTimeSlots(9, 18, 60) : utils.generateTimeSlots(8, 20, 60);
  const todayStr = utils.formatDate(new Date());

  try {
    // 获取房间列表
    let rooms = [];
    if (roomFilter) {
      const room = window.MOCK_ROOMS?.find(r => r.id === parseInt(roomFilter));
      if (room) rooms = [room];
    } else {
      rooms = window.MOCK_ROOMS || [];
    }

    if (rooms.length === 0) {
      container.innerHTML = `
        <div style="padding:60px 20px;text-align:center">
          <div class="empty-state-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="48" height="48">
              <rect x="3" y="4" width="18" height="18" rx="2"/>
            </svg>
          </div>
          <div class="empty-state-title">暂无会议室</div>
        </div>
      `;
      return;
    }

    // 批量获取所有预定数据
    const bookingPromises = [];
    for (const room of rooms) {
      for (const date of weekDates) {
        const dateStr = utils.formatDate(date);
        bookingPromises.push(
          api.getRoomSchedule(room.id, dateStr)
            .then(res => res.data.map(b => ({ ...b, roomName: room.name, roomId: room.id, date: dateStr })))
            .catch(() => [])
        );
      }
    }
    
    const allBookingResults = await Promise.all(bookingPromises);
    const allBookings = allBookingResults.flat();

    // 构建快速查找的 Map
    const bookingMap = new Map();
    allBookings.forEach(b => {
      const hour = new Date(b.startTime).getHours();
      const key = `${b.roomId}_${b.startTime.split('T')[0]}_${hour}`;
      if (!bookingMap.has(key)) {
        bookingMap.set(key, []);
      }
      bookingMap.get(key).push(b);
    });

    // 移动端优化：调整时间列宽度和字体大小
    const timeColWidth = isMobile ? '55px' : '70px';
    const fontSize = isMobile ? '10px' : '11px';
    const cellMinHeight = isMobile ? '50px' : '70px';
    
    // 生成日历 HTML
    let html = `
      <div style="min-width:${isMobile ? '600px' : '800px'}; overflow-x:auto">
        <!-- 头部：星期和日期 -->
        <div style="display:grid;grid-template-columns:${timeColWidth} repeat(7,1fr);border-bottom:1px solid var(--color-border);background:var(--color-bg);position:sticky;top:0;z-index:10">
          <div style="padding:8px 6px;font-size:${fontSize};font-weight:600;color:var(--color-text-tertiary);border-right:1px solid var(--color-border);text-align:center">时间</div>
          ${weekDates.map(d => {
            const dStr = utils.formatDate(d);
            const isToday = dStr === todayStr;
            const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
            return `
              <div style="padding:8px 4px;text-align:center;border-right:1px solid var(--color-border-light);
                          ${isToday ? 'background:var(--color-primary);color:white' : ''}">
                <div style="font-size:${isMobile ? '10px' : '11px'};font-weight:600;opacity:${isToday ? 0.8 : 0.6}">${dayNames[d.getDay()]}</div>
                <div style="font-size:${isMobile ? '14px' : '18px'};font-weight:700">${d.getDate()}</div>
              </div>
            `;
          }).join('')}
        </div>
    `;

    // 生成每个时间段的格子
    for (const slot of timeSlots) {
      const [sh] = slot.split(':').map(Number);
      html += `
        <div style="display:grid;grid-template-columns:${timeColWidth} repeat(7,1fr);border-bottom:1px solid var(--color-border-light);min-height:${cellMinHeight}">
          <div style="padding:4px 6px;font-size:${fontSize};color:var(--color-text-tertiary);font-weight:500;
                      display:flex;align-items:flex-start;justify-content:center;
                      border-right:1px solid var(--color-border);background:var(--color-bg)">
            ${slot}
          </div>
      `;
      
      for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
        const date = weekDates[dayIndex];
        const dateStr = utils.formatDate(date);
        
        // 查找该时间段该房间的所有预定
        const dayBookings = [];
        for (const room of rooms) {
          const key = `${room.id}_${dateStr}_${sh}`;
          const bookingsAtHour = bookingMap.get(key) || [];
          dayBookings.push(...bookingsAtHour);
        }
        
        // 去重
        const uniqueBookings = [];
        const seen = new Set();
        for (const b of dayBookings) {
          if (!seen.has(b.id)) {
            seen.add(b.id);
            uniqueBookings.push(b);
          }
        }
        
        if (uniqueBookings.length === 0) {
          // 空闲时段 - 白底
          html += `
            <div style="padding:4px;border-right:1px solid var(--color-border-light);cursor:pointer;
                        display:flex;align-items:center;justify-content:center;
                        font-size:${isMobile ? '10px' : '12px'};color:var(--color-text-tertiary);background:white;
                        transition:all 0.2s ease;position:relative"
                 onclick="CalendarPage.quickBook('${dateStr}','${slot}')"
                 onmouseover="this.style.background='var(--color-primary-light)';this.innerHTML='<span style=\\'font-size:16px;color:var(--color-primary)\\'>+</span>'"
                 onmouseout="this.style.background='white';this.innerHTML=''">
            </div>
          `;
        } else {
          // 有预定，显示预定信息
          html += `
            <div style="padding:4px;border-right:1px solid var(--color-border-light);display:flex;flex-direction:column;gap:3px;overflow:hidden;background:var(--color-booked-bg)">
              ${uniqueBookings.slice(0, isMobile ? 1 : 2).map(b => `
                <div style="background:var(--color-booked);color:white;border-radius:3px;padding:${isMobile ? '3px 4px' : '4px 6px'};
                            font-size:${isMobile ? '9px' : '10px'};font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
                            cursor:pointer;transition:all 0.2s ease;text-align:center"
                     title="${utils.escapeHtml(b.subject)} (${utils.escapeHtml(b.roomName)})"
                     onclick="CalendarPage.showBookingDetail(${b.id})"
                     onmouseover="this.style.opacity='0.9'"
                     onmouseout="this.style.opacity='1'">
                  ${roomFilter ? '' : `<span style="opacity:0.8">${utils.escapeHtml(b.roomName)}</span> `}
                  ${utils.escapeHtml(b.subject.length > (isMobile ? 8 : 12) ? b.subject.substring(0, isMobile ? 8 : 12) + '...' : b.subject)}
                </div>
              `).join('')}
              ${uniqueBookings.length > (isMobile ? 1 : 2) ? `<div style="font-size:9px;color:var(--color-text-secondary);text-align:center">+${uniqueBookings.length - (isMobile ? 1 : 2)}</div>` : ''}
            </div>
          `;
        }
      }
      html += `</div>`;
    }

    html += `
      <div style="padding:10px 12px;border-top:1px solid var(--color-border);display:flex;flex-wrap:wrap;gap:12px;font-size:${isMobile ? '10px' : '12px'};color:var(--color-text-tertiary);background:var(--color-bg)">
        <span style="font-weight:600">说明：</span>
        <span><span style="display:inline-block;width:10px;height:10px;background:white;border:1px solid var(--color-border);border-radius:2px;margin-right:4px"></span> 空闲时段</span>
        <span><span style="display:inline-block;width:10px;height:10px;background:var(--color-booked);border-radius:2px;margin-right:4px"></span> 已预定</span>
        <span>点击空白时段快速预定</span>
      </div>
    </div>`;
    
    container.innerHTML = html;
    
    // 日历渲染完成后，重新绑定菜单按钮
    setTimeout(() => {
      if (window.App && window.App.setupMobileMenu) {
        window.App.setupMobileMenu();
      }
    }, 100);
    
  } catch (e) {
    console.error('渲染日历失败', e);
    container.innerHTML = `
      <div style="padding:60px 20px;text-align:center">
        <div class="empty-state-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="48" height="48">
            <circle cx="12" cy="12" r="10"/>
            <line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
        </div>
        <div class="empty-state-title">加载失败</div>
        <div class="empty-state-desc">${utils.escapeHtml(e.message || '请稍后重试')}</div>
        <button class="btn btn-secondary btn-sm" onclick="location.reload()" style="margin-top:12px">重试</button>
      </div>
    `;
    
    // 即使加载失败也要重新绑定菜单
    setTimeout(() => {
      if (window.App && window.App.setupMobileMenu) {
        window.App.setupMobileMenu();
      }
    }, 100);
  }
}