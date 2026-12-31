// Endereço e chave PÚBLICA (sb_publishable_...) do Supabase: podem ficar à vista, quem protege os dados é o login.
// Nunca coloque aqui a chave secreta (secret / service_role).
window.BUONA_CONFIG = {
  supabaseUrl: 'https://btclszxukkyzdkphqaia.supabase.co',
  supabaseKey: 'sb_publishable_t-NkDcwHNwhFcQSo7C9vWg_C3JnCDff',
  recuperar: 'https://ratto.app.br/matarello/', // para onde vai o link de trocar a senha
  recuperarNome: 'Matarello',
  cadastro: false // o projeto não aceita contas novas: some o botão Primeiro acesso
};
