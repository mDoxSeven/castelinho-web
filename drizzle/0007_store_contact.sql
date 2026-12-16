UPDATE configuration
SET value = json_set(
  value,
  '$.address', 'Rua Francisco Severo, Itabaininha',
  '$.phone', '(79) 99968-4401'
)
WHERE key = 'settings';
