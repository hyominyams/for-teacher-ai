package main

import (
	"io"
	"os"
	"os/exec"
	"path/filepath"
)

func main() {
	if len(os.Args) >= 2 && (os.Args[1] == "--dpapi-protect" || os.Args[1] == "--dpapi-unprotect") {
		input, err := io.ReadAll(os.Stdin)
		if err != nil {
			os.Exit(2)
		}
		var out []byte
		if os.Args[1] == "--dpapi-protect" {
			out, err = dpapiProtect(input)
		} else {
			out, err = dpapiUnprotect(input)
		}
		if err != nil {
			os.Exit(3)
		}
		if _, err := os.Stdout.Write(out); err != nil {
			os.Exit(4)
		}
		return
	}

	exe, err := os.Executable()
	if err != nil {
		os.Exit(1)
	}
	dir := filepath.Dir(exe)
	cmd := exec.Command(filepath.Join(dir, "node.exe"), "--no-warnings", filepath.Join(dir, "host.cjs"))
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "FORTEACHER_HOST_EXE="+exe)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	if err := cmd.Run(); err != nil {
		os.Exit(1)
	}
}
