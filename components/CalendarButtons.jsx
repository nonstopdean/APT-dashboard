'use client';

import React from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { googleUrl, icsOf } from '../lib/calendar';

// v384: 일정 하나를 달력에 넣는 버튼 둘. 이 사이트는 알림을 보내지 못해서 폰 달력의 알림을 빌려 쓴다.
export default function CalendarButtons({ event, chip, what }) {
  const save = () => {
    const url = URL.createObjectURL(new Blob([icsOf(event, Date.now())], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'auction-date.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  return (
    <div data-cal="1" style={{ margin: '0 0 10px' }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 12, color: PALETTE.textSecondary }}>📅 {what} 달력에 넣기</span>
        <a data-cal-google="1" href={googleUrl(event)} target="_blank" rel="noreferrer" style={{ ...chip(false), textDecoration: 'none' }}>구글 달력 ↗</a>
        <button type="button" data-cal-ics="1" onClick={save} style={chip(false)}>아이폰·다른 달력</button>
      </div>
      <p style={{ fontSize: 11, lineHeight: 1.6, color: PALETTE.textMuted, margin: '4px 0 0' }}>「아이폰·다른 달력」 파일에는 3일 전과 하루 전 알림이 들어 있어요. 구글 달력은 내 달력에 정해 둔 알림대로 울려요. 날짜가 바뀌면 달력은 저절로 바뀌지 않아요.</p>
    </div>
  );
}
