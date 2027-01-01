// 파일 용도: 선택한 라이브 채널의 9종 상태·이벤트·정비·운영·조치 요약을 내부 용어 없이 렌더링한다.
import { buildViewerSummaryCards, type ClientEventsPayload, type ViewerSummaryCardModel } from './live-types.ts';

type Props = {
  payload: ClientEventsPayload | null;
  en: boolean;
};

function Card({ card }: { card: ViewerSummaryCardModel }) {
  const dynamicProps: Record<string, string> = {
    [card.viewerSafeAttrName]: 'viewer-safe',
  };
  return (
    <section
      className="live-summary-card"
      data-testid={card.testId}
      data-client-digest-schema={card.schema}
      aria-label={card.ariaLabel}
      {...dynamicProps}
    >
      <header className="live-summary-card-head">
        <h4>{card.title}</h4>
        <p>{card.subtitle}</p>
      </header>
      {card.items.length === 0 ? (
        <p className="live-summary-empty">{card.emptyText}</p>
      ) : (
        <ul className="live-summary-list">
          {card.items.map((item, index) => (
            <li key={index} className="live-summary-item"
              {...Object.fromEntries(Object.entries(item.states ?? {}).map(([field, value]) => [
                'data-' + field.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase()), value,
              ]))}>
              <strong>{item.headline}</strong>
              {item.body && <span className="live-summary-body">{item.body}</span>}
              {item.meta.length > 0 && (
                <div className="live-summary-meta">
                  {item.meta.map((tag, tagIdx) => (
                    <span key={tagIdx} className="live-summary-field">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function LiveSummaries({ payload, en }: Props) {
  const cards = buildViewerSummaryCards(payload, en);
  return (
    <div className="live-summary-sections" data-testid="client-live-status-summaries" data-view-id={payload?.view?.viewId}>
      {cards.map(card => (
        <Card key={card.testId} card={card} />
      ))}
    </div>
  );
}
