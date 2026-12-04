import { Card, Col, Row, Statistic } from 'antd'
import { useNavigate } from 'react-router-dom'
import { movementRowsLabel } from '../../utils/movementHint'
import { formatKpiMass } from './formatMass'

interface ProductionAgingCardProps {
  overdueLines: number
  overdueTons: number
  warningLines: number
  warningTons: number
  warehouseCode?: number
}

export function ProductionAgingCard({
  overdueLines,
  overdueTons,
  warningLines,
  warningTons,
  warehouseCode,
}: ProductionAgingCardProps) {
  const navigate = useNavigate()
  const open = (level: 'overdue' | 'warning') => {
    const params = new URLSearchParams({ level })
    if (warehouseCode != null) {
      params.set('warehouse_code', String(warehouseCode))
    }
    navigate(`/logistics/production-aging?${params.toString()}`)
  }

  return (
    <Row gutter={[16, 16]}>
      <Col flex="1 1 240px">
        <Card
          hoverable
          onClick={() => open('overdue')}
          style={overdueLines > 0 ? { borderColor: '#ffa39e' } : undefined}
        >
          <Statistic
            title="Дольше срока производства"
            value={formatKpiMass(overdueTons)}
            suffix="т"
            valueStyle={overdueLines > 0 ? { color: '#cf1322' } : undefined}
          />
          <div>{movementRowsLabel(overdueLines)}</div>
        </Card>
      </Col>
      <Col flex="1 1 240px">
        <Card
          hoverable
          onClick={() => open('warning')}
          style={warningLines > 0 ? { borderColor: '#ffe58f' } : undefined}
        >
          <Statistic
            title="Скоро срок производства"
            value={formatKpiMass(warningTons)}
            suffix="т"
            valueStyle={warningLines > 0 ? { color: '#d48806' } : undefined}
          />
          <div>{movementRowsLabel(warningLines)}</div>
        </Card>
      </Col>
    </Row>
  )
}
