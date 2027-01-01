import { X, Calendar, Hash, Type } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Checkbox } from '../ui/checkbox';
import { columnName } from '../../lib/grid';
import { FilterConfig } from '../../types/csv';

interface FilterRowProps {
  filter: FilterConfig;
  headers: string[];
  onUpdate: (updates: Partial<FilterConfig>) => void;
  onRemove: () => void;
}

const operatorOptions = {
  text: [
    { value: 'contains', label: 'を含む' },
    { value: 'equals', label: 'と等しい' },
    { value: 'startsWith', label: 'で始まる' },
    { value: 'endsWith', label: 'で終わる' },
    { value: 'isEmpty', label: 'が空欄' },
    { value: 'isNotEmpty', label: 'が空欄でない' },
    { value: 'regex', label: '正規表現に一致' },
  ],
  number: [
    { value: 'equals', label: 'と等しい' },
    { value: 'greater', label: 'より大きい' },
    { value: 'less', label: 'より小さい' },
    { value: 'greaterOrEqual', label: '以上' },
    { value: 'lessOrEqual', label: '以下' },
    { value: 'between', label: 'の範囲内' },
    { value: 'isEmpty', label: 'が空欄' },
    { value: 'isNotEmpty', label: 'が空欄でない' },
  ],
  date: [
    { value: 'equals', label: 'と等しい' },
    { value: 'dateAfter', label: 'より後' },
    { value: 'dateBefore', label: 'より前' },
    { value: 'dateRange', label: 'の範囲内' },
    { value: 'isEmpty', label: 'が空欄' },
    { value: 'isNotEmpty', label: 'が空欄でない' },
  ],
};

const dataTypeIcons = {
  text: Type,
  number: Hash,
  date: Calendar,
};

export function FilterRow({ filter, headers, onUpdate, onRemove }: FilterRowProps) {
  const dataType = filter.dataType || 'text';
  const Icon = dataTypeIcons[dataType];
  const availableOperators = operatorOptions[dataType];

  const requiresValue = !['isEmpty', 'isNotEmpty'].includes(filter.operator);
  const requiresSecondValue = ['between', 'dateRange'].includes(filter.operator);

  const handleColumnChange = (value: string) => {
    onUpdate({ column: parseInt(value) });
  };

  const handleDataTypeChange = (value: string) => {
    const newDataType = value as 'text' | 'number' | 'date';
    // Reset operator when data type changes
    const defaultOperator = operatorOptions[newDataType][0].value;
    onUpdate({
      dataType: newDataType,
      operator: defaultOperator as FilterConfig['operator']
    });
  };

  const handleOperatorChange = (value: string) => {
    onUpdate({ operator: value as FilterConfig['operator'] });
  };

  return (
    <div className="flex items-center gap-2">
      <Checkbox
        aria-label="この条件を使う"
        checked={filter.isActive}
        onCheckedChange={(checked) => onUpdate({ isActive: !!checked })}
      />

      <Icon className="h-4 w-4 text-muted-foreground" />

      <Select value={filter.column.toString()} onValueChange={handleColumnChange}>
        <SelectTrigger className="h-8 w-44">
          <SelectValue placeholder="列を選択" />
        </SelectTrigger>
        <SelectContent>
          {headers.map((_, index) => (
            <SelectItem key={index} value={index.toString()}>
              {columnName(headers, index)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={dataType} onValueChange={handleDataTypeChange}>
        <SelectTrigger className="h-8 w-24">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="text">文字</SelectItem>
          <SelectItem value="number">数値</SelectItem>
          <SelectItem value="date">日付</SelectItem>
        </SelectContent>
      </Select>

      <Select value={filter.operator} onValueChange={handleOperatorChange}>
        <SelectTrigger className="h-8 w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {availableOperators.map((op) => (
            <SelectItem key={op.value} value={op.value}>
              {op.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {requiresValue && (
        <Input
          autoFocus={!filter.value}
          placeholder="値"
          value={filter.value}
          onChange={(e) => onUpdate({ value: e.target.value })}
          className="h-8 w-40"
          type={dataType === 'number' ? 'number' : dataType === 'date' ? 'date' : 'text'}
        />
      )}

      {requiresSecondValue && (
        <Input
          placeholder="まで"
          value={filter.value2 || ''}
          onChange={(e) => onUpdate({ value2: e.target.value })}
          className="h-8 w-40"
          type={dataType === 'number' ? 'number' : dataType === 'date' ? 'date' : 'text'}
        />
      )}

      <Button
        variant="ghost"
        size="sm"
        onClick={onRemove}
        aria-label="この条件を削除"
        title="この条件を削除"
        className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
      >
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}