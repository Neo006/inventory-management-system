import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { ErrorState, LoadingState } from '../../../components/shared/states';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { ApiError } from '../../../lib/api/apiError';
import { formatDateTime } from '../../../lib/dates';
import { localizedName, useLanguage } from '../../../lib/localized';
import { useSession } from '../../auth/session/sessionContext';
import { stockErrorKey } from '../../stock/stockErrors';
import { useStockMovement } from '../hooks/useStockHistory';
import { useMovementLabel } from '../movementLabel';
import type { StockMovementDetails } from '../types';
import { CorrectionAction } from './CorrectionAction';
import { CorrectionModal } from './CorrectionModal';

function MovementFacts({ movement }: { movement: StockMovementDetails }): ReactElement {
  const { t } = useTranslation();
  const language = useLanguage();
  const movementLabel = useMovementLabel();
  const none = t('stockHistory.details.none');
  const { product, user } = movement;

  const facts: [string, ReactNode][] = [
    [t('movements.columns.date'), formatDateTime(movement.createdAt, language)],
    [
      t('stockHistory.columns.product'),
      <Link to={`/products/${encodeURIComponent(product.id)}`}>
        {localizedName(product, language)}
      </Link>,
    ],
    [t('stockHistory.details.sku'), product.sku],
    [t('movements.columns.movement'), movementLabel(movement)],
    [t('stockHistory.details.previousStock'), movement.previousStock],
    [t('stockHistory.details.newStock'), movement.newStock],
    [t('movements.columns.reason'), t(`movements.reason.${movement.reason}`)],
    [t('movements.columns.user'), `${user.firstName} ${user.lastName}`],
    [t('stockHistory.details.supplier'), movement.supplier?.name ?? none],
    [t('stockHistory.details.reference'), movement.reference ?? none],
    [t('stockHistory.details.notes'), movement.notes ?? none],
  ];

  return (
    <dl className="facts">
      {facts.map(([term, value]) => (
        <div key={term} className="facts__item">
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface MovementDetailsModalProps {
  id: string;
  /** Shows the movement that this one corrects, or that corrects it. */
  onOpen: (id: string) => void;
  onClose: () => void;
}

/** For every role. Only an Admin is offered a correction. */
export function MovementDetailsModal({
  id,
  onOpen,
  onClose,
}: MovementDetailsModalProps): ReactElement {
  const { t } = useTranslation();
  const query = useStockMovement(id);
  const body = useRef<HTMLDivElement>(null);
  const shown = useRef(id);
  const session = useSession();
  const isAdmin = session.status === 'authenticated' && session.user.role === 'ADMIN';
  const [correcting, setCorrecting] = useState(false);
  const unanswered = useRef(new Set<string>());
  const formOpen = correcting && isAdmin;
  const wasOpen = useRef(formOpen);

  // The button that opened the form may be gone with the role, and the focus with it.
  useEffect(() => {
    if (wasOpen.current && !formOpen && !body.current?.contains(document.activeElement)) {
      body.current?.focus();
    }
    wasOpen.current = formOpen;
  }, [formOpen]);

  // The button that led to another movement is gone, and the focus with it.
  useEffect(() => {
    if (shown.current !== id) {
      shown.current = id;
      body.current?.focus();
    }
  }, [id]);

  const content = (): ReactElement => {
    if (query.error instanceof ApiError && query.error.code === 'RESOURCE_NOT_FOUND') {
      return <p role="alert">{t('stockHistory.details.notFound')}</p>;
    }
    const movement = query.data;
    return (
      <>
        {query.isError && (
          <ErrorState
            message={t(stockErrorKey(query.error))}
            onRetry={() => void query.refetch()}
          />
        )}
        {!movement && !query.isError && <LoadingState />}
        {movement && (
          <>
            <MovementFacts movement={movement} />
            {movement.correctsMovementId && (
              <Button onClick={() => onOpen(movement.correctsMovementId!)}>
                {t('stockHistory.details.viewCorrected')}
              </Button>
            )}
            {movement.correctedByMovementId && (
              <Button onClick={() => onOpen(movement.correctedByMovementId!)}>
                {t('stockHistory.details.viewCorrection')}
              </Button>
            )}
            {isAdmin && !query.isError && !movement.correctedByMovementId && (
              <CorrectionAction
                key={movement.id}
                productId={movement.product.id}
                busy={query.isFetching}
                onStart={() => setCorrecting(true)}
              />
            )}
          </>
        )}
      </>
    );
  };

  return (
    <Modal title={t('stockHistory.details.title')} onClose={onClose}>
      <div ref={body} tabIndex={-1}>
        {content()}
      </div>
      {/* Stays open whatever a later read says, to report the outcome. */}
      {formOpen && query.data && (
        <CorrectionModal
          movement={query.data}
          unanswered={unanswered}
          onCorrected={(correctionId) => {
            setCorrecting(false);
            onOpen(correctionId);
          }}
          onClose={() => setCorrecting(false)}
        />
      )}
    </Modal>
  );
}
