' ---------------------------------------------------------------------------
' Sobe a ponte do Pipo SEM abrir janela.
'
' Por que existe: a tarefa do Agendador chamava o .cmd direto, e cada plantao
' piscava um console na tela. O Leandro viu e perguntou "ta abrindo uma janela
' do MS-Dos, e voce?". Era eu. O jeito limpo seria rodar a tarefa como S4U, que
' nao usa sessao interativa, mas isso pede privilegio de administrador e o
' Windows recusou com "acesso negado".
'
' Entao a tarefa chama este wrapper: o terceiro argumento do Run e o modo da
' janela, e 0 quer dizer oculta. O True no fim faz o wrapper ESPERAR o plantao
' terminar, que e o que mantem a tarefa marcada como em execucao e faz o
' MultipleInstances=IgnoreNew valer de verdade -- sem isso o Agendador acharia
' que acabou e subiria um segundo plantao em cima do primeiro a cada 5 minutos.
' ---------------------------------------------------------------------------
Dim shell
Set shell = CreateObject("WScript.Shell")
shell.Run """C:\Projetos\vila-da-familia\scripts\ponte-servico.cmd""", 0, True
