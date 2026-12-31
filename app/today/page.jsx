import TodayTrades from '../../components/TodayTrades';

export const metadata = {
  title: '오늘 공개된 아파트 실거래 · 도갱노노',
  description: '수도권 시·군별로 그날 새로 공개된 아파트 실거래와 최고가 경신을 카드로 봅니다.',
};

export default function TodayPage() {
  return <TodayTrades />;
}
