import React, { useState } from 'react';
import { View, Platform } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { isValidDate, isValidTime } from '../lib/trip';
import { Button, Field } from './ui';
export function DateControl({
  value,
  change,
  label,
  time = false,
}: {
  value: string;
  change: (v: string) => void;
  label: string;
  time?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const initial = time
    ? new Date('2027-01-01T' + (isValidTime(value) ? value : '09:00') + ':00')
    : isValidDate(value)
      ? new Date(value + 'T12:00:00')
      : new Date();
  return (
    <View style={{ gap: 6 }}>
      <Field
        label={label}
        value={value}
        onChangeText={change}
        placeholder={time ? '09:30' : 'YYYY-MM-DD'}
      />
      {Platform.OS === 'web' ? (
        <input
          aria-label={time ? 'Pick a time' : 'Pick a date'}
          style={{
            fontSize: 16,
            padding: 10,
            color: '#163b31',
            borderRadius: 12,
            border: '1px solid #d4ded6',
            background: 'white',
            width: '100%',
            boxSizing: 'border-box',
          }}
          type={time ? 'time' : 'date'}
          value={value}
          onChange={(e) => change(e.currentTarget.value)}
        />
      ) : (
        <>
          <Button
            small
            variant="ghost"
            title={open ? 'Done' : time ? 'Pick Banff time' : 'Pick date'}
            onPress={() => setOpen(!open)}
          />
          {open && (
            <DateTimePicker
              mode={time ? 'time' : 'date'}
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              themeVariant="light"
              style={{ width: '100%' }}
              value={initial}
              is24Hour
              onDismiss={() => setOpen(false)}
              onValueChange={(_, d) => {
                const pad = (v: number) => String(v).padStart(2, '0');
                change(
                  time
                    ? pad(d.getHours()) + ':' + pad(d.getMinutes())
                    : d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()),
                );
                if (Platform.OS !== 'ios') setOpen(false);
              }}
            />
          )}
        </>
      )}
    </View>
  );
}
