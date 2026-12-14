# A ponte do Pipo no Agendador de Tarefas

Registrada em **14/12/2026**, a pedido do Leandro, depois de a ponte cair duas
vezes no mesmo dia e ele ficar falando sozinho no jogo ("tá na roça agora...").

## O que foi criado

| peça | o que faz |
| --- | --- |
| tarefa `VilaRaizes-PontePipo` | sobe a ponte no logon e **repete a cada 5 min** com `IgnoreNew` — se o plantão morrer por qualquer motivo, o próximo reergue em até 5 min |
| `scripts/ponte-servico.vbs` | wrapper que roda o `.cmd` **com a janela oculta** (`Run ..., 0, True`) |
| `scripts/ponte-servico.cmd` | o plantão em si: `node scripts/pipo-ponte.mjs VILA-TT4C2-W4TBQ --minutos 110`, com log |
| `registro/ponte-AAAA-MM-DD.log` | um log por dia, fora do git |

Por que o wrapper `.vbs`: a tarefa chamando o `.cmd` direto piscava um console
na tela a cada plantão. O jeito certo seria rodar como `S4U` (sem sessão
interativa), mas isso **pede administrador** e o Windows recusou com "acesso
negado". O `.vbs` resolve sem privilégio nenhum.

## Comandos

Ver se está de pé:

```powershell
Get-ScheduledTask -TaskName "VilaRaizes-PontePipo" | Select-Object State
```

Ver o plantão de hoje:

```powershell
Get-Content "C:\Projetos\vila-da-familia\registro\ponte-$(Get-Date -Format yyyy-MM-dd).log" -Tail 30
```

Desligar por um tempo (volta com `Enable-ScheduledTask`):

```powershell
Disable-ScheduledTask -TaskName "VilaRaizes-PontePipo"
```

Remover de vez:

```powershell
Unregister-ScheduledTask -TaskName "VilaRaizes-PontePipo" -Confirm:$false
```

## O que isto NÃO resolve

A ponte ficar viva e **registrar** tudo é uma coisa; **responder** é outra. Quem
escreve a resposta do Pipo é o modelo, no chat. Com a tarefa no ar nenhum recado
se perde — fica no log do dia até alguém ler — mas a resposta continua chegando
quando o Claude está aberto, não em segundos. O "tá na roça" vai ficar raro, não
vai sumir.

A chave da vila está fixa no `.cmd` (`VILA-TT4C2-W4TBQ`). Para uma segunda vila,
é outra tarefa com outro `.cmd`, ou um parâmetro.
