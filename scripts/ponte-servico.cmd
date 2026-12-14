@echo off
rem ---------------------------------------------------------------------------
rem A ponte do Pipo como servico da maquina, nao como filho de uma sessao.
rem
rem Por que isto existe: a ponte vinha rodando dentro da sessao do Claude Code.
rem Quando a sessao encerrava, o processo ia junto -- e o Leandro ficava falando
rem sozinho. Em 14/12 isso aconteceu duas vezes no mesmo dia; ele mandou recado,
rem nao teve resposta, e a tela dele mostrou "Pipo ta na roca agora". A ponte
rem caiu calada, que e o pior jeito de cair.
rem
rem Agora quem segura e o Agendador de Tarefas: ele sobe isto no logon e repete
rem a cada 5 minutos com IgnoreNew, entao se o processo morrer por qualquer
rem motivo (rede, reboot, erro) a proxima repeticao reergue sozinha. Sem mim.
rem
rem Cada plantao dura 110 min e sai limpo; a repeticao pega o proximo.
rem O log fica em registro\ponte-AAAA-MM-DD.log, um por dia.
rem ---------------------------------------------------------------------------
setlocal
set RAIZ=C:\Projetos\vila-da-familia
set NODE=C:\nvm4w\nodejs\node.exe
set CHAVE=VILA-TT4C2-W4TBQ

cd /d "%RAIZ%" || exit /b 1
if not exist "%RAIZ%\registro" mkdir "%RAIZ%\registro"

rem Data em AAAA-MM-DD sem depender do formato regional do Windows.
for /f %%d in ('%NODE% -e "process.stdout.write(new Date().toISOString().slice(0,10))"') do set HOJE=%%d
set LOG=%RAIZ%\registro\ponte-%HOJE%.log

echo. >> "%LOG%"
echo ===== plantao comecando %DATE% %TIME% ===== >> "%LOG%"
"%NODE%" "%RAIZ%\scripts\pipo-ponte.mjs" %CHAVE% --minutos 110 >> "%LOG%" 2>&1
echo ===== plantao encerrado %DATE% %TIME% (codigo %ERRORLEVEL%) ===== >> "%LOG%"
endlocal
