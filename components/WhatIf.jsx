'use client';

import React from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { fmtEok } from '../lib/region-brief';
import { whatIfs } from '../lib/my-homes';

// v353: 재개발 빌라 — 얼마까지 주고 사도 신축 시세보다 덜 드는지, 계획이 틀어지면 어떻게 되는지.
export default function WhatIf({ h, ctx, title }) {
  const rows = whatIfs(h, ctx);
  if (!rows) return null;
  const buy = Math.round(Number(h.buy) * 10000);
  const { fair } = rows[0];
  const gap = fair - buy;
  const over = rows[0].diff < 0;
  const RED = '#B23A2E';
  const cell = { padding: '7px 6px', fontSize: 12.5, borderTop: `1px solid ${PALETTE.border}`, textAlign: 'left', verticalAlign: 'top', whiteSpace: 'normal', wordBreak: 'keep-all', color: PALETTE.textPrimary };
  const head = { ...cell, borderTop: 'none', fontSize: 11.5, color: PALETTE.textMuted, fontWeight: 600 };
  return (
    <div data-whatif={h.id} style={{ border: `1px solid ${PALETTE.border}`, borderRadius: 10, padding: 12, marginTop: 10, fontSize: 13, lineHeight: 1.6 }}>
      <strong style={{ overflowWrap: 'anywhere' }}>💡 {title} · 얼마까지면 괜찮을까</strong>
      <div data-whatif-sum="1" style={{ marginTop: 4 }}>
        {fair > 0
          ? <>매수가 <strong style={{ color: PALETTE.accentDark }}>{fmtEok(fair)}</strong>까지면 지금 신축 시세보다 덜 들어요. {over
            ? <strong style={{ color: RED }}>지금 넣은 {fmtEok(buy)}은 {fmtEok(-gap)} 비싸요.</strong>
            : <>지금 넣은 {fmtEok(buy)}은 {fmtEok(gap)} 여유가 있어요.</>}</>
          : <strong style={{ color: RED }}>분담금이 커서 매수가를 아무리 깎아도 지금 신축 시세보다 더 들어요.</strong>}
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 6 }}>
        <thead><tr><th style={head}>이렇게 되면</th><th style={head}>신축 시세보다</th><th style={head}>괜찮은 매수가</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-whatif-row={r.id}>
              <th scope="row" style={{ ...cell, fontWeight: 600 }}>{r.label}</th>
              <td style={{ ...cell, fontWeight: 700, color: r.diff < 0 ? RED : cell.color }}>{fmtEok(Math.abs(r.diff))} {r.diff < 0 ? '더 듦' : '덜 듦'}</td>
              <td style={cell}>{r.fair > 0 ? `${fmtEok(r.fair)}까지` : '없음'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '8px 0 0', lineHeight: 1.6 }}>
        {h.rg && <strong>권리가액이 어림값이라 이 결과도 어림이에요. </strong>}위 표의 「다 합친 돈」이 신축 시세와 같아지는 매수가예요. 비워 둔 칸의 비용은 빠져 있어서, 채우면 더 내려가요. 2년과 10%는 예로 든 숫자이고 예측이 아니에요. 늦어지면 이자{Number(h.rentM) > 0 && Number(h.rentY) > 0 ? '와 월세' : ''}가 늘어요. 집값이 오르는 경우는 넣지 않았어요.
      </p>
    </div>
  );
}
